import json
import pytest
from app import season_summaries as ss
from app.export_season_summaries import scalar, measure, public_preview, pitcher, hitter


def test_units_are_explicit():
    h={d["key"]:d for d in ss.METRICS["hitter"]}
    p={d["key"]:d for d in ss.METRICS["pitcher"]}
    assert h["whiff_pct"]["format"]=="fraction_pct"
    assert p["whiff_pct"]["format"]=="percent"
    assert measure({"value":0.25,"status":"ok","denominator":100},"test")["value"]==0.25
    assert scalar(25,"test")["value"]==25
    assert scalar(None,"model","not_qualified")["status"]=="not_qualified"
    with pytest.raises(ValueError):
        scalar(float("nan"),"test")


def test_public_preview_strips_internal_metadata():
    data={"generated_at":"test","records":[{"role":"hitter","season":2026,"mlbam_id":12,"name":"Player",
          "teams":["BOS"],"metrics":{"decision_plus":{"value":100,"status":"retrospective_export","source":"retrospective_model","raw_score":2,"support":500,"note":"private"}},
          "arsenal":[]}]}
    result=public_preview(data)
    assert result["edition"]=="public-preview"
    assert result["records"][0]["metrics"]["decision_plus"]=={"value":100,"status":"retrospective_export","source":"retrospective_model"}


def test_public_mode_never_reads_private(monkeypatch,tmp_path):
    monkeypatch.setenv("HUB_EDITION","public")
    monkeypatch.delenv("HUB_PUBLIC_SUMMARY_PREVIEW",raising=False)
    monkeypatch.setattr(ss,"PUBLIC_PATH",tmp_path/"missing.json")
    monkeypatch.setattr(ss,"PRIVATE_PATH",tmp_path/"private.json")
    ss.PRIVATE_PATH.write_text('{"secret":"test"}')
    assert ss.summary_response()["status"]=="unavailable"
    monkeypatch.setenv("HUB_PUBLIC_SUMMARY_PREVIEW","1")
    monkeypatch.setattr(ss,"PREVIEW_PATH",tmp_path/"preview.json")
    assert ss.summary_response()["status"]=="unavailable"


def test_identity_and_scope_rejected():
    row={"role":"hitter","season":2025,"mlbam_id":123,"name":"Player"}
    with pytest.raises(ValueError,match="scope"):
        hitter(row,{"player":{"mlbam_id":124},"season":2025,"is_full_season":True,"selected_pitches":1})
    row["role"]="pitcher"
    with pytest.raises(ValueError,match="scope"):
        pitcher(row,{"pitcher":{"mlb_id":123},"query":{"season":2025,"team":"BOS"},"sample":{"pitches":1}})


def test_validator_rejects_incomplete_or_duplicate():
    data={"schema_version":1,"edition":"private","generated_at":"test","records":[]}
    with pytest.raises(ValueError,match="coverage mismatch"):
        ss.validate(data,"private")
    row={"role":"hitter","season":2025,"mlbam_id":123,"name":"Test","teams":[],"metrics":{"count_pitches":scalar(1,"dashboard_counts")},"arsenal":[]}
    data["records"]=[row,row]
    with pytest.raises(ValueError,match="duplicate"):
        ss.validate(data,"private")


def test_hitter_projection_preserves_source_scale_and_status():
    row={"role":"hitter","season":2026,"mlbam_id":123,"name":"Test"}
    stats={"counts":{},"published_bat_tracking":{"status":"snapshot_unavailable"}}
    for d in ss.METRICS["hitter"]:
        k=d["key"]
        if k.startswith("count_"):
            stats["counts"][k[6:]]=100
        elif d["source"]=="hitter_analysis":
            stats.setdefault(d["group"],{})[k]={"value":0.25,"status":"ok","numerator":25,"denominator":100}
    result=hitter(row,{"player":{"mlbam_id":123},"season":2026,"is_full_season":True,"selected_pitches":100,
                       "stats":stats,"available_teams":["BOS"],"published_fangraphs":{"status":"published_full_season","season":2026,"values":{"wrc_plus":125}},
                       "phase7_scores":{"decision_plus":{"status":"retrospective_export","score":0.8,"display_index":111.2,"supported_pitches":300},
                                        "respected_plus":{"status":"not_qualified","score":None}}})
    assert result["metrics"]["whiff_pct"]["value"]==0.25
    assert result["metrics"]["whiff_pct"]["denominator"]==100
    assert result["metrics"]["fg_wrc_plus"]["value"]==125
    assert result["metrics"]["decision_plus"]["value"]==111.2
    assert result["metrics"]["decision_plus"]["raw_score"]==0.8
    assert result["metrics"]["respected_plus"]["value"] is None


def test_pitcher_projection_preserves_percent_scale_and_arsenal():
    row={"role":"pitcher","season":2026,"mlbam_id":123,"name":"Test"}
    sample={d["key"][6:]:100 for d in ss.METRICS["pitcher"] if d["key"].startswith("count_")}
    overall={d["key"]:25.0 for d in ss.METRICS["pitcher"] if not d["key"].startswith("count_")}
    overall.update(xwoba_scored_pa=100,xwoba_eligible_pa=100,expected_run_value_pitch_count=100,
                   expected_run_value_coverage_pct=100,expected_run_value_quality="ok",run_value_pitch_count=100,
                   run_value_denominator=100,run_value_coverage_pct=100,barrel_classified_bbe_count=50,
                   barrel_bbe_count=50)
    result=pitcher(row,{"pitcher":{"mlb_id":123,"teams":["BOS"]},"query":{"season":2026},"sample":sample,
                        "overall":overall,"arsenal":[{"pitch_type":"FF","pitch_name":"Four-seam","pitch_count":100,"usage_pct":100,"unapproved":"ignored"}]})
    assert result["metrics"]["whiff_pct"]["value"]==25
    assert result["arsenal"][0]["pitch_count"]==100
    assert "unapproved" not in result["arsenal"][0]


def test_available_metrics_are_season_specific_and_keep_zero(monkeypatch):
    records=[
        {"role":"hitter","season":2025,"mlbam_id":1,"metrics":{"decision_plus":{"value":None,"status":"season_unavailable"},"count_hr":{"value":0,"status":"ok"}},"arsenal":[]},
        {"role":"hitter","season":2026,"mlbam_id":1,"metrics":{"decision_plus":{"value":None,"status":"not_qualified"}},"arsenal":[]},
        {"role":"hitter","season":2026,"mlbam_id":2,"metrics":{"decision_plus":{"value":100,"status":"retrospective_export"}},"arsenal":[]},
    ]
    monkeypatch.setattr(ss,"snapshot",lambda:{"edition":"private","generated_at":"test","records":records})
    result=ss.summary_response(player_id=1)
    assert result["available_metrics"]["hitter_2025"]==["count_hr"]
    assert result["available_metrics"]["hitter_2026"]==["decision_plus"]
    assert result["available_metrics"]["pitcher_2025"]==[]
    assert result["records"][1]["metrics"]["decision_plus"]["value"] is None
    board=ss.summary_response(role="hitter",season=2025)
    assert board["available_metrics"]==result["available_metrics"]

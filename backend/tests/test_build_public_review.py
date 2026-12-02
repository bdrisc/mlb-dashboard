import json
import pytest
from app.build_public_review import make_profiles, project, public_reports, response, validate_candidate, write_bundle


def test_report_cohort_is_hosted_and_never_embedded():
    data=public_reports()
    assert len(data["records"])==100
    assert all(r["embed_url"] is None and r["url"].startswith("https://") for r in data["records"])
    assert {r["role"] for r in data["records"]}=={"hitter","pitcher"}


def test_candidate_rejects_private_even_before_export():
    with pytest.raises(ValueError,match="edition"):
        validate_candidate({"schema_version":1,"edition":"private"})


def test_projection_drops_unapproved_fields():
    assert project({"id":123,"name":"Test","private_note":"secret"},("id","name"))=={"id":123,"name":"Test"}


def test_profiles_current_roster_only_and_statistical_only():
    details=[{"team":{"id":111,"name":"Boston","roster_type":"40Man","roster_as_of":"2026-12-01","roster_fetched_at":"2026-12-01T12:00:00"},"roster":[{"id":1,"full_name":"A","bats":"R","throws":"R","position":"P","position_type":"Pitcher","status":"Active","private_note":"secret"}]}]
    rows=[{"mlbam_id":2,"name":"B"}]
    profiles=make_profiles(details,rows,[])
    assert profiles[1]["current_rosters"]==profiles[1]["roster_history"]
    assert profiles[2]["current_rosters"]==[]
    assert profiles[2]["player"]["bats"] is None
    assert "private_note" not in json.dumps(profiles)


def test_board_preserves_null_and_strips_arsenal():
    row={"role":"hitter","season":2025,"mlbam_id":1,"metrics":{"decision_plus":{"value":None,"status":"unavailable","source":"model"}},"arsenal":[{"pitch_name":"ignored"}]}
    result=response({"generated_at":"test"},[row],{},board=True)
    assert result["edition"]=="public-preview"
    assert result["records"][0]["metrics"]["decision_plus"]=={"value":None,"status":"unavailable"}
    assert result["records"][0]["arsenal"]==[]
    assert row["arsenal"]


def test_write_bundle_is_review_only_and_files_are_sharded(tmp_path):
    row={"role":"hitter","season":2026,"mlbam_id":123,"name":"Test","teams":[],
         "metrics":{"count_pa":{"value":10,"status":"ok","source":"test"}},"arsenal":[]}
    data={"generated_at":"test","records":[row]}
    reports={"edition":"public","records":[]}
    result=write_bundle(tmp_path,data,[],[],{},reports)
    assert result["publication_approved"] is False
    manifest=json.loads((tmp_path/"review-data/review-manifest.json").read_text())
    assert manifest["status"]=="LOCAL_REVIEW_ONLY"
    assert "players/123-summaries.json" in manifest["sha256"]
    board=json.loads((tmp_path/"review-data/boards/hitter-2026.json").read_text())
    assert board["records"][0]["metrics"]["count_pa"]=={"value":10,"status":"ok"}
    assert (tmp_path/"robots.txt").is_file()

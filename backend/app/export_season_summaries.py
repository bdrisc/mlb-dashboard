"""Read-only local dashboard extraction; resumable verified season-summary export."""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import httpx

from .dashboard_integration import PRIVATE_DEFAULT, load_manifest, local_base
from .dashboard_manifest import get
from .season_summaries import (METRICS, EXPECTED, PRIVATE_PATH, PREVIEW_PATH, LOCAL_DATA,
                               ARSENAL_KEYS, finite, key, counts, validate)

CHECKPOINT = LOCAL_DATA / "season_summary_checkpoint.json"
AUDIT = LOCAL_DATA / "season_summary_audit.json"


def atomic(path, obj):
    raw = json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
            temp = Path(stream.name)
            stream.write(raw)
        os.replace(temp, path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)
    return raw


def scalar(value, source, status="ok", **extra):
    if value is not None and not finite(value):
        raise ValueError("Unexpected nonnumeric source metric")
    return {"value": value, "status": status if value is not None else (status if status != "ok" else "not_available"),
            "source": source, **extra}


def measure(obj, source):
    if not isinstance(obj, dict) or "value" not in obj or "status" not in obj:
        raise ValueError("Source metric shape changed")
    meta = {k: obj[k] for k in ("numerator", "denominator", "note", "coverage") if k in obj}
    return scalar(obj["value"], obj.get("source", source), obj["status"], **meta)


def hitter(row, data):
    pid, year = row["mlbam_id"], row["season"]
    if data["player"]["mlbam_id"] != pid or data["season"] != year or data["is_full_season"] is not True or data["selected_pitches"] <= 0:
        raise ValueError("Hitter identity or full-season scope mismatch")
    s = data["stats"]
    fg = data["published_fangraphs"]
    bat = s["published_bat_tracking"]
    scores = data["phase7_scores"]
    out = {}
    for d in METRICS["hitter"]:
        k, group, source = d["key"], d["group"], d["source"]
        if k.startswith("count_"):
            out[k] = scalar(s["counts"][k[6:]], source)
        elif source == "fangraphs":
            if fg["status"] == "published_full_season" and fg["season"] != year:
                raise ValueError("Published hitter season mismatch")
            out[k] = scalar(fg.get("values", {}).get(k[3:]) if fg["status"] == "published_full_season" else None,
                            source, fg["status"])
        elif source == "savant":
            out[k] = measure(bat["metrics"][k[7:]], source) if bat["status"] == "published_full_season" else scalar(None,source,bat["status"])
        elif source == "retrospective_model":
            model = scores[k]
            status = model["status"]
            val = model.get("display_index" if k == "decision_plus" else "score") if status == "retrospective_export" else None
            extra = {"note": "Frozen retrospective full-season output; not a forecast."}
            if status == "retrospective_export":
                extra.update({a:model[b] for a,b in (("support","supported_pitches" if k=="decision_plus" else "pitches"),
                            ("eligible","eligible_pitches"),("coverage","coverage_pct"),("interval","interval"),("raw_score","score")) if b in model})
            out[k] = scalar(val,source,status,**extra)
        else:
            out[k] = measure(s[group][k], source)
    return {**{k:row[k] for k in ("role","season","mlbam_id","name")},
            "teams":data["available_teams"],"metrics":out,"arsenal":[]}


def pitcher(row, data):
    pid, year = row["mlbam_id"], row["season"]
    if data["pitcher"]["mlb_id"] != pid or data["query"] != {"season":year} or data["sample"]["pitches"] <= 0:
        raise ValueError("Pitcher identity or full-season scope mismatch")
    overall = data["overall"]
    out = {}
    for d in METRICS["pitcher"]:
        k, source = d["key"], d["source"]
        if k.startswith("count_"):
            out[k] = scalar(data["sample"][k[6:]], source)
        else:
            if k not in overall:
                raise ValueError("Missing pitcher source metric: "+k)
            extra = {}
            if k == "xwoba_against":
                extra.update(support=overall["xwoba_scored_pa"],eligible=overall["xwoba_eligible_pa"])
                source = overall.get("xwoba_source", source)
                if source == "savant":
                    extra["note"] = "Published Baseball Savant full-season xwOBA; support and eligible counts refer to local scoring coverage."
            elif k == "expected_run_value_per_100":
                extra.update(support=overall["expected_run_value_pitch_count"],coverage=overall["expected_run_value_coverage_pct"],
                             note=str(overall["expected_run_value_quality"]))
            elif k == "run_value_per_100":
                extra.update(support=overall["run_value_pitch_count"],eligible=overall["run_value_denominator"],
                             coverage=overall["run_value_coverage_pct"])
            elif k == "barrel_pct":
                extra.update(support=overall["barrel_classified_bbe_count"],eligible=overall["barrel_bbe_count"])
            out[k] = scalar(overall[k],source,**extra)
    arsenal = [{k:p.get(k) for k in ARSENAL_KEYS} for p in data["arsenal"]]
    return {**{k:row[k] for k in ("role","season","mlbam_id","name")},
            "teams":data["pitcher"]["teams"],"metrics":out,"arsenal":arsenal}


def collect(client, manifest, bases, checkpoint=CHECKPOINT, fresh=False):
    records = sorted(manifest["records"], key=key)
    if counts(records) != EXPECTED:
        raise ValueError("Phase 2 manifest does not match audited full-league counts")
    signature = hashlib.sha256(json.dumps({"manifest":manifest,"bases":bases,"metrics":METRICS,
        "exporter_sha256":hashlib.sha256(Path(__file__).read_bytes()).hexdigest()},sort_keys=True).encode()).hexdigest()
    done = {}
    if not fresh and checkpoint.exists():
        saved=json.loads(checkpoint.read_text(encoding="utf-8"))
        if saved["signature"] != signature:
            raise ValueError("Checkpoint source/config changed. Use --fresh after confirming source.")
        done = {key(r):r for r in saved["records"]}
        if len(done)!=len(saved["records"]) or not set(done) <= {key(r) for r in records}:
            raise ValueError("Checkpoint key mismatch")
    for i,row in enumerate(records,1):
        k=key(row)
        if k in done:
            continue
        role,year,pid=k
        endpoint=f"{role}s/{pid}/"+("analysis" if role=="hitter" else "profile")
        try:
            data=get(client,bases[role],endpoint,season=year)
            done[k]=(hitter if role=="hitter" else pitcher)(row,data)
        except Exception as exc:
            atomic(checkpoint,{"signature":signature,"records":list(done.values())})
            raise RuntimeError(f"Export failed at {role}/{year}/{pid}: {exc}") from exc
        if i%25==0 or i==len(records):
            atomic(checkpoint,{"signature":signature,"records":list(done.values())})
            print(f"Export {i}/{len(records)}: {role} {year}",flush=True)
    result={"schema_version":1,"edition":"private","generated_at":datetime.now(timezone.utc).isoformat(),
            "records":[done[key(r)] for r in records]}
    validate(result,"private")
    return result


def public_preview(data):
    # Separate local candidate: only explicitly enumerated statistical fields, never
    # entire upstream responses, URLs, model artifacts, video or notes. Not a license.
    return {"schema_version":1,"edition":"public-preview","generated_at":data["generated_at"],
            "records":[{"role":r["role"],"season":r["season"],"mlbam_id":r["mlbam_id"],"name":r["name"],
                        "teams":r["teams"],"metrics":{k:{"value":c["value"],"status":c["status"],"source":c["source"]}
                        for k,c in r["metrics"].items()},"arsenal":r["arsenal"]} for r in data["records"]]}


def audit(data, raw, preview, preview_raw):
    return {"status":"PASS","counts":counts(data["records"]),
            "private_bytes":len(raw),"private_gzip_bytes":len(gzip.compress(raw,mtime=0)),
            "public_preview_bytes":len(preview_raw),"public_preview_gzip_bytes":len(gzip.compress(preview_raw,mtime=0)),
            "private_sha256":hashlib.sha256(raw).hexdigest(),"public_preview_sha256":hashlib.sha256(preview_raw).hexdigest(),
            "metric_availability":{f"{role}_{year}":{d["key"]:sum(r["metrics"].get(d["key"],{}).get("value") is not None for r in data["records"] if r["role"]==role and r["season"]==year)
                                  for d in METRICS[role]} for role in ("hitter","pitcher") for year in (2025,2026)},
            "publication":"Local review only; redistribution clearance not established."}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pitcher-url",default="http://127.0.0.1:8080")
    p.add_argument("--hitter-url",default="http://127.0.0.1:5000")
    p.add_argument("--fresh",action="store_true",help="Discard checkpoint reuse and re-read all profiles")
    args=p.parse_args()
    manifest=load_manifest(PRIVATE_DEFAULT,"private")
    bases={"pitcher":local_base(args.pitcher_url),"hitter":local_base(args.hitter_url)}
    with httpx.Client(timeout=120,trust_env=False,follow_redirects=False) as client:
        result=collect(client,manifest,bases,fresh=args.fresh)
    candidate=public_preview(result)
    validate(candidate,"public-preview")
    raw=atomic(PRIVATE_PATH,result)
    preview_raw=atomic(PREVIEW_PATH,candidate)
    report=audit(result,raw,candidate,preview_raw)
    atomic(AUDIT,report)
    CHECKPOINT.unlink(missing_ok=True)
    print(json.dumps({k:v for k,v in report.items() if k!="metric_availability"},indent=2),flush=True)
    print("Full metric availability audit:",AUDIT)


if __name__=="__main__":
    main()

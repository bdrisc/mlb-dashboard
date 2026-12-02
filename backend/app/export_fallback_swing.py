"""Export only original full-season advanced bat tracking and OOF Swing+ scores."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import httpx
from .dashboard_integration import local_base
from .dashboard_manifest import get
from .export_season_summaries import atomic
from .export_fallback_hitters import BASE, ROOT, number, integer
from .season_summaries import LOCAL_DATA

DEST=ROOT/"frontend/public-release/swing-supplement.json.gz"
CHECKPOINT=LOCAL_DATA/"fallback_swing_checkpoint.json"
FIELDS=("attack_angle","tilt","attack_direction","contact_x","contact_y")
TARGETS=("contact_rate","xwobacon")

def project(pid,year,a,expected):
    if a["mlbam_id"]!=pid or a["player"]["mlbam_id"]!=pid or a["season"]!=year:
        raise ValueError("Swing source identity mismatch")
    if a["scope"]["group_by"]!="families" or any(v is not None for k,v in a["scope"].items() if k!="group_by"):
        raise ValueError("Expected unfiltered full season")
    tracking=a["bat_tracking"]["overall"]
    if tracking["pitches"]!=expected:raise ValueError("Frozen pitch count mismatch")
    published=a["published_advanced_swing"]
    metrics={}
    for k in FIELDS:
        local=tracking["metrics"][k]
        pub=published.get("metrics",{}).get(k) or {}
        use_pub=published["status"]=="published_full_season" and pub.get("value") is not None
        metrics[k]={"value":number(pub["value"] if use_pub else local["value"]),
                    "source":"savant" if use_pub else "local",
                    "sample":integer(published["competitive_swings"] if use_pub else local.get("included",local["measured"]))}
    model=a["published_swing_plus"]
    if model["status"] not in ("season_side_descriptive","no_eligible_model_profile"):
        raise ValueError("Unexpected model scope")
    profiles=[]
    for p in model["profiles"]:
        if p["mlbam_id"]!=pid or p["season"]!=year or p["side"] not in ("L","R"):raise ValueError("Model identity mismatch")
        profiles.append({"side":p["side"],**{k:number((p["scores"].get(k) or {}).get("oof_plus")) for k in TARGETS}})
    if len({p["side"] for p in profiles})!=len(profiles) or bool(profiles)!=(model["status"]=="season_side_descriptive"):
        raise ValueError("Model profile coverage mismatch")
    return {"mlbam_id":pid,"season":year,"pitch_rows":expected,"metrics":metrics,"model_status":model["status"],"profiles":profiles}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hitter-url",default="http://127.0.0.1:5000")
    p.add_argument("--sample",type=int,default=0,help="Test N records without writing a release artifact")
    p.add_argument("--fresh",action="store_true")
    p.add_argument("--authorize-public-release",action="store_true")
    args=p.parse_args()
    if args.sample<0 or (not args.sample and not args.authorize_public_release):p.error("Full export requires explicit release authorization")
    raw=BASE.read_bytes(); base_hash=hashlib.sha256(raw).hexdigest()
    pkg=json.loads(gzip.decompress(raw));files=pkg["files"]
    covered={r["mlbam_id"] for r in json.loads(files["analytics.json"])["records"]}
    rows=[r for year in (2025,2026) for r in json.loads(files[f"boards/hitter-{year}.json"])["records"] if r["mlbam_id"] not in covered]
    rows.sort(key=lambda r:(r["season"],r["mlbam_id"]))
    expected={f"{r['mlbam_id']}-{r['season']}":r["metrics"]["count_pitches"]["value"] for r in rows}
    signature=hashlib.sha256((base_hash+hashlib.sha256(Path(__file__).read_bytes()).hexdigest()).encode()).hexdigest()
    done={}
    if not args.sample and not args.fresh and CHECKPOINT.exists():
        cp=json.loads(CHECKPOINT.read_text(encoding="utf-8"))
        if cp["signature"]!=signature:raise ValueError("Checkpoint changed; rerun with --fresh")
        done=cp["records"]
        if not set(done)<=set(expected):raise ValueError("Checkpoint identity mismatch")
    base=local_base(args.hitter_url)
    with httpx.Client(timeout=120,trust_env=False,follow_redirects=False) as client:
        selected=rows[:args.sample] if args.sample else rows
        for i,r in enumerate(selected,1):
            pid,year=r["mlbam_id"],r["season"];key=f"{pid}-{year}"
            if key in done:continue
            try:
                a=get(client,base,f"hitters/{pid}/swing-mechanics",season=year,group_by="families")
                done[key]=project(pid,year,a,expected[key])
            except Exception:
                if not args.sample:atomic(CHECKPOINT,{"signature":signature,"records":done})
                raise
            if not args.sample and (i%20==0 or i==len(selected)):atomic(CHECKPOINT,{"signature":signature,"records":done})
            if i%20==0 or i==len(selected):print(f"Export {i}/{len(selected)}",flush=True)
    if args.sample:
        print(json.dumps({"status":"PASS","sample":len(done),"eligible":len(rows),"first":next(iter(done.values()),None)},indent=2))
        return
    if set(done)!=set(expected):raise ValueError("Incomplete swing coverage")
    payload={"schema_version":1,"base_sha256":base_hash,"authorization":"owner-directed-public-release","third_party_clearance":"unverified","records":done}
    encoded=json.dumps(payload,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    tmp=DEST.with_suffix(".tmp");tmp.write_bytes(gzip.compress(encoded,mtime=0));tmp.replace(DEST)
    CHECKPOINT.unlink(missing_ok=True)
    print(json.dumps({"status":"PASS","records":len(done),"archive_bytes":DEST.stat().st_size,"archive_sha256":hashlib.sha256(DEST.read_bytes()).hexdigest()},indent=2))
if __name__=="__main__":main()

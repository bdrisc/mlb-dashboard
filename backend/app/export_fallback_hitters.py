"""Export only full-season aggregate hitter fallback tables from the local engine."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import httpx
from .dashboard_integration import local_base
from .dashboard_manifest import get
from .export_season_summaries import atomic
from .season_summaries import LOCAL_DATA, finite

ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/"frontend/public-release/snapshot.json.gz"
DEST=ROOT/"frontend/public-release/hitter-supplement.json.gz"
CHECKPOINT=LOCAL_DATA/"fallback_hitter_checkpoint.json"
MEASURES={"avg":("traditional","avg"),"slg":("traditional","slg"),"xwoba":("expected","xwoba"),
          "swing_pct":("discipline","swing_pct"),"chase_pct":("discipline","chase_pct"),
          "whiff_pct":("discipline","whiff_pct"),"hard_hit_pct":("contact_quality","hard_hit_pct"),
          "barrel_pct":("contact_quality","barrel_pct"),"avg_ev":("contact_quality","avg_ev")}
COUNTS=[f"{b}-{s}" for b in range(4) for s in range(3)]
def number(v):
    if v is not None and not finite(v): raise ValueError("Unexpected numeric source field")
    return v
def integer(v):
    if type(v) is not int or v<0: raise ValueError("Invalid count")
    return v
def metrics(r):
    return {k:number(r[group][key]["value"]) for k,(group,key) in MEASURES.items()}
def project(pid,year,analysis,visuals,expected_pitches):
    for source in (analysis,visuals):
        if source["player"]["mlbam_id"]!=pid or source["season"]!=year:
            raise ValueError("Source identity mismatch")
        if source["filters"]["group_by"]!="families" or any(v is not None for k,v in source["filters"].items() if k!="group_by"):
            raise ValueError("Source must be an unfiltered full season")
    if not analysis["is_full_season"] or analysis["selected_pitches"]!=expected_pitches or visuals["sample"]["pitch_rows"]!=expected_pitches:
        raise ValueError("Source pitch count does not match frozen summary")
    families=[{"label":g["label"],"pitches":integer(g["pitches"]),"avg_velocity":number(g["avg_velocity"]),
               "share_pct":number(g["share_pct"]),"pa":integer(g["pa_ended"]),**metrics(g)} for g in analysis["groups"]]
    if sum(g["pitches"] for g in families)!=expected_pitches: raise ValueError("Family pitch count mismatch")
    platoon=[{"label":h+"HP","pa":integer(analysis["platoon_splits"][h]["counts"]["pa"]),
              **metrics(analysis["platoon_splits"][h])} for h in ("R","L") if h in analysis["platoon_splits"]]
    counts=[{"count":c["count"],"tracked":integer(c["tracked"]),"swings":integer(c["swings"]),
             "whiffs":integer(c["whiffs"]),"swing_pct":number(c["swing_pct"]),"whiff_pct":number(c["whiff_pct"])} for c in visuals["by_count"]]
    if [c["count"] for c in counts]!=COUNTS or any(c["whiffs"]>c["swings"] or c["swings"]>c["tracked"] for c in counts):
        raise ValueError("Count bin mismatch")
    for c in counts:
        for k,n,d in (("swing_pct","swings","tracked"),("whiff_pct","whiffs","swings")):
            expected=c[n]/c[d] if c[d] else None
            if (expected is None and c[k] is not None) or (expected is not None and (c[k] is None or abs(c[k]-expected)>0.000001)):
                raise ValueError("Count rate denominator mismatch")
    return {"mlbam_id":pid,"season":year,"pitch_rows":expected_pitches,"families":families,"platoon":platoon,"counts":counts}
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
                a=get(client,base,f"hitters/{pid}/analysis",season=year,group_by="families")
                v=get(client,base,f"hitters/{pid}/visuals",season=year,group_by="families")
                done[key]=project(pid,year,a,v,expected[key])
            except Exception:
                if not args.sample:atomic(CHECKPOINT,{"signature":signature,"records":done})
                raise
            if not args.sample and (i%20==0 or i==len(selected)):atomic(CHECKPOINT,{"signature":signature,"records":done})
            if i%20==0 or i==len(selected):print(f"Export {i}/{len(selected)}",flush=True)
    if args.sample:
        print(json.dumps({"status":"PASS","sample":len(done),"eligible":len(rows),"first":next(iter(done.values()),None)},indent=2))
        return
    if set(done)!=set(expected):raise ValueError("Incomplete fallback coverage")
    payload={"schema_version":1,"base_sha256":base_hash,"authorization":"owner-directed-public-release","third_party_clearance":"unverified","records":done}
    encoded=json.dumps(payload,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    tmp=DEST.with_suffix(".tmp");tmp.write_bytes(gzip.compress(encoded,mtime=0));tmp.replace(DEST)
    CHECKPOINT.unlink(missing_ok=True)
    print(json.dumps({"status":"PASS","records":len(done),"archive_bytes":DEST.stat().st_size,"archive_sha256":hashlib.sha256(DEST.read_bytes()).hexdigest()},indent=2))
if __name__=="__main__":main()

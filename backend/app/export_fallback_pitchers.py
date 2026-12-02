"""Export allowlisted full-season pitcher aggregates from the local dashboard only."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
from .dashboard_integration import local_base
from .dashboard_manifest import get
from .export_season_summaries import atomic
from .export_fallback_hitters import BASE, ROOT, number, integer
from .season_summaries import LOCAL_DATA
import httpx

DEST=ROOT/"frontend/public-release/pitcher-supplement.json.gz"
CHECKPOINT=LOCAL_DATA/"fallback_pitcher_checkpoint.json"
ARSENAL="pitch_count usage_pct run_value_per_100 expected_run_value_per_100 stuff_plus location_plus pitching_plus avg_velocity avg_effective_velocity max_velocity avg_spin avg_spin_axis spin_efficiency_pct avg_arm_angle horizontal_break vertical_break release_extension avg_release_height avg_release_side release_point_sd_inches hb_vs_avg ivb_vs_avg vaa vaa_adj haa haaaa whiff_pct zone_whiff_pct out_of_zone_whiff_pct swstr_pct putaway_pct csw_pct zone_pct chase_pct barrel_pct".split()
PLATOON="pitch_count plate_appearances whiff_pct chase_pct strikeout_pct walk_pct hard_hit_pct gb_pct fb_pct ld_pct pu_pct xwoba_on_contact fip xfip siera".split()
TTO="pitch_count plate_appearances strikeout_pct walk_pct k_minus_bb_pct whiff_pct xwoba_against run_value_per_100".split()
SEPARATION="velocity_gap_mph horizontal_difference_inches vertical_difference_inches movement_gap_inches release_gap_inches late_separation_inches".split()
COUNTS={f"{b}-{s}" for b in range(4) for s in range(3)}
def nums(row,keys):
    return {k:number(row[k]) for k in keys}
def text(v):
    if v is not None and (not isinstance(v,str) or len(v)>100):raise ValueError("Invalid label")
    return v
def pitch(row,keys):
    return {"pitch_type":text(row["pitch_type"]),"pitch_name":text(row["pitch_name"]),**nums(row,keys)}
def project(pid,year,p,c,expected):
    if p["pitcher"]["mlb_id"]!=pid or c["pitcher_id"]!=pid or p["query"]!={"season":year} or c["query"]!={"season":year}:
        raise ValueError("Source identity or season mismatch")
    if p["sample"]["pitches"]!=expected or c["sample"]["pitches"]!=expected:raise ValueError("Frozen pitch count mismatch")
    arsenal=[pitch(r,ARSENAL) for r in p["arsenal"]]
    if sum(integer(r["pitch_count"]) for r in arsenal)!=expected:raise ValueError("Arsenal pitch count mismatch")
    platoon=[{"label":text(r["label"]),**nums(r,PLATOON)} for r in p["platoon_splits"]]
    tto=[{"label":text(r["label"]),"turn":integer(r["turn"]),**nums(r,TTO)} for r in p["times_through_order_splits"]["performance"]]
    mix=[{"label":text(r["label"]),"turn":integer(r["turn"]),"pitch_count":integer(r["pitch_count"]),"pitches":[pitch(x,["pitch_count","usage_pct"]) for x in r["pitches"]]} for r in p["times_through_order_splits"]["pitch_mix"]]
    usage=[{"count":text(r["count"]),**pitch(r,["pitch_count","usage_pct"])} for r in c["charts"]["usage_by_count"]["rows"]]
    if any(r["count"] not in COUNTS for r in usage) or sum(integer(r["pitch_count"]) for r in usage)!=expected:raise ValueError("Usage count mismatch")
    roles=[{"label":text(r["label"]),"metric":text(r["metric"]),"most_effective":[text(x) for x in r["most_effective"]],"best_vs_peers":[text(x) for x in r["best_vs_peers"]],
            "cells":[{"pitch_type":text(x["pitch_type"]),"value":number(x["display_value"] if x["display_value"] is not None else x["value"]),"percentile":number(x["percentile"]),"sample":integer(x["sample"]),"minimum":integer(x["minimum"]),"peer_count":integer(x["peer_count"]),"status":text(x["status"])} for x in r["cells"]]} for r in p["pitch_roles"]["rows"]]
    separation=[{"pitch_a":text(r["pitch_a"]),"pitch_b":text(r["pitch_b"]),**nums(r,SEPARATION)} for r in p["pitch_separation"]["pairs"]]
    return {"mlbam_id":pid,"season":year,"pitch_rows":expected,"xwoba_on_contact":number(p["overall"]["xwoba_on_contact"]),"arsenal":arsenal,"platoon":platoon,"tto":tto,"tto_mix":mix,"usage":usage,"roles":roles,"separation":separation}
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pitcher-url",default="http://127.0.0.1:8080")
    ap.add_argument("--sample",type=int,default=0)
    ap.add_argument("--fresh",action="store_true")
    ap.add_argument("--authorize-public-release",action="store_true")
    args=ap.parse_args()
    if args.sample<0 or (not args.sample and not args.authorize_public_release):ap.error("Full export requires explicit authorization")
    raw=BASE.read_bytes();base_hash=hashlib.sha256(raw).hexdigest()
    pkg=json.loads(gzip.decompress(raw));files=pkg["files"]
    covered={r["mlbam_id"] for r in json.loads(files["analytics.json"])["records"]}
    rows=[r for year in (2025,2026) for r in json.loads(files[f"boards/pitcher-{year}.json"])["records"] if r["mlbam_id"] not in covered]
    rows.sort(key=lambda r:(r["season"],r["mlbam_id"]))
    expected={f"{r['mlbam_id']}-{r['season']}":r["metrics"]["count_pitches"]["value"] for r in rows}
    signature=hashlib.sha256((base_hash+hashlib.sha256(Path(__file__).read_bytes()).hexdigest()).encode()).hexdigest()
    done={}
    if not args.sample and not args.fresh and CHECKPOINT.exists():
        cp=json.loads(CHECKPOINT.read_text(encoding="utf-8"))
        if cp["signature"]!=signature:raise ValueError("Checkpoint changed; rerun with --fresh")
        done=cp["records"]
        if not set(done)<=set(expected):raise ValueError("Checkpoint identity mismatch")
    base=local_base(args.pitcher_url)
    selected=rows[:args.sample] if args.sample else rows
    with httpx.Client(timeout=120,trust_env=False,follow_redirects=False) as client:
        for i,r in enumerate(selected,1):
            pid,year=r["mlbam_id"],r["season"];key=f"{pid}-{year}"
            if key in done:continue
            try:
                p=get(client,base,f"pitchers/{pid}/profile",season=year)
                c=get(client,base,f"pitchers/{pid}/charts",season=year)
                done[key]=project(pid,year,p,c,expected[key])
            except Exception:
                if not args.sample:atomic(CHECKPOINT,{"signature":signature,"records":done})
                print(f"Failed at {key}",flush=True)
                raise
            if not args.sample and (i%20==0 or i==len(selected)):atomic(CHECKPOINT,{"signature":signature,"records":done})
            if i%20==0 or i==len(selected):print(f"Export {i}/{len(selected)}",flush=True)
    if args.sample:
        print(json.dumps({"status":"PASS","sample":len(done),"eligible":len(rows),"first":{k:len(v) if isinstance(v,list) else v for k,v in next(iter(done.values()),{}).items()}},indent=2))
        return
    if set(done)!=set(expected):raise ValueError("Incomplete fallback coverage")
    payload={"schema_version":1,"base_sha256":base_hash,"authorization":"owner-directed-public-release","third_party_clearance":"unverified","records":done}
    tmp=DEST.with_suffix(".tmp");tmp.write_bytes(gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode(),mtime=0));tmp.replace(DEST)
    CHECKPOINT.unlink(missing_ok=True)
    print(json.dumps({"status":"PASS","records":len(done),"archive_bytes":DEST.stat().st_size,"archive_sha256":hashlib.sha256(DEST.read_bytes()).hexdigest()},indent=2))
if __name__=="__main__":main()

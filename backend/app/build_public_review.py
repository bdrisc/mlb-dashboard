"""Generate an explicitly LOCAL static-site review from the public-preview edition.

No release approval or publishing functionality. Never run a deployment from this output.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
from collections import defaultdict

import httpx

from .dashboard_integration import PUBLIC_MANIFEST, PUBLIC_BASES, load_manifest, report_url, ROLES
from .season_summaries import PREVIEW_PATH, EXPECTED, METRICS, available_metrics, validate

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "frontend" / ".public-review"
BASE = "http://127.0.0.1:8002"
TEAM_KEYS = ("id","name","abbreviation","league","division","roster_count","roster_as_of","roster_fetched_at","roster_type")
PLAYER_KEYS = ("id","full_name","position","position_type","bats","throws","status","jersey_number")
SUMMARY_KEYS = ("teams","teams_with_rosters","unique_rostered_players","last_roster_sync_at","roster_type")


def project(row, keys):
    return {k: row[k] for k in keys}


def public_reports():
    manifest = load_manifest(PUBLIC_MANIFEST, "public")
    return {"edition":"public","status":"ready","seasons":[2026],
            "source":"Existing public workload-based report cohort; local static review.",
            "records":[{**project(r,("role","mlbam_id","name","season")),
                        "url":report_url(r["role"],r["mlbam_id"],r["season"],PUBLIC_BASES),
                        "embed_url":None} for r in manifest["records"]]}


def validate_candidate(data):
    validate(data, "public-preview")
    if set(data) != {"schema_version","edition","generated_at","records"}:
        raise ValueError("Unexpected candidate metadata")
    for row in data["records"]:
        for cell in row["metrics"].values():
            if set(cell) != {"value","status","source"} or not isinstance(cell["status"],str) or not isinstance(cell["source"],str):
                raise ValueError("Candidate contains unexpected metric metadata")
    return data


def response(data, rows, available, *, board=False):
    if board:
        rows = [{**r,"metrics":{k:project(c,("value","status")) for k,c in r["metrics"].items()},
                 "arsenal":[]} for r in rows]
    return {"status":"ready","edition":"public-preview","generated_at":data["generated_at"],
            "records":rows,"metrics":METRICS,"available_metrics":available}


def get(client,path):
    r=client.get(BASE+path)
    r.raise_for_status()
    return r.json()


def collect_rosters(client, reports):
    actual=get(client,"/api/analytics")
    expected={ (r["role"],r["mlbam_id"],r["season"],r["name"],r["url"]) for r in reports["records"] }
    found={ (r["role"],r["mlbam_id"],r["season"],r["name"],r["url"]) for r in actual["records"] }
    if actual["edition"]!="public" or actual["status"]!="ready" or len(actual["records"])!=100 or found!=expected or any(r.get("embed_url") is not None for r in actual["records"]):
        raise ValueError("Run Hub in public preview mode; report cohort/isolation mismatch")
    teams=[project(t,TEAM_KEYS) for t in get(client,"/api/teams")["teams"]]
    if len(teams)!=30 or len({t["id"] for t in teams})!=30:
        raise ValueError("Expected all 30 teams")
    details=[]
    for team in teams:
        if type(team["id"]) is not int or team["id"]<=0:
            raise ValueError("Invalid team identity")
        raw=get(client,f"/api/teams/{team['id']}")
        if project(raw["team"],TEAM_KEYS)!=team:
            raise ValueError("Roster snapshot changed during export")
        roster=[project(p,PLAYER_KEYS) for p in raw["roster"]]
        if len(roster)!=(team["roster_count"] or 0) or len({p["id"] for p in roster})!=len(roster):
            raise ValueError("Roster coverage mismatch")
        if any(type(p["id"]) is not int or p["id"]<=0 for p in roster):
            raise ValueError("Invalid player identity")
        details.append({"team":team,"roster":roster})
    summary=project(get(client,"/api/summary"),SUMMARY_KEYS)
    if summary["teams"]!=30 or summary["teams_with_rosters"]!=sum(t["roster_as_of"] is not None for t in teams) or summary["unique_rostered_players"]!=len({p["id"] for d in details for p in d["roster"]}):
        raise ValueError("Directory summary mismatch")
    return teams,details,summary


def make_profiles(details, records, reports):
    # Current saved 40-man snapshots only. No private roster history is copied.
    profiles={}
    for d in details:
        t=d["team"]
        for p in d["roster"]:
            pid=p["id"]
            profile=profiles.setdefault(pid,{"player":{"id":pid,"full_name":p["full_name"],
                "bats":p["bats"],"throws":p["throws"],"primary_position":p["position"],
                "position_type":p["position_type"]},"current_rosters":[],"roster_history":[]})
            a={"team_id":t["id"],"team_name":t["name"],"roster_type":t["roster_type"],
               "as_of":t["roster_as_of"],"fetched_at":t["roster_fetched_at"],"position":p["position"],
               "status":p["status"],"is_latest_snapshot":True}
            profile["current_rosters"].append(a)
            profile["roster_history"].append(a)
    for r in records+reports:
        pid=r["mlbam_id"]
        profiles.setdefault(pid,{"player":{"id":pid,"full_name":r["name"],"bats":None,"throws":None,
            "primary_position":None,"position_type":None},"current_rosters":[],"roster_history":[]})
    return profiles


def write_bundle(out,data,teams,details,summary,reports):
    data_dir=out/"review-data"
    hashes={}
    def write(path,obj):
        p=data_dir/path
        p.parent.mkdir(parents=True,exist_ok=True)
        payload=json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode("utf-8")
        p.write_bytes(payload)
        hashes[path]=hashlib.sha256(payload).hexdigest()
    available=available_metrics(data["records"])
    by_player=defaultdict(list)
    by_board=defaultdict(list)
    for r in data["records"]:
        by_player[r["mlbam_id"]].append(r)
        by_board[(r["role"],r["season"])].append(r)
    profiles=make_profiles(details,data["records"],reports["records"])
    write("teams.json",{"teams":teams})
    write("summary.json",summary)
    write("analytics.json",reports)
    for d in details:
        write(f"teams/{d['team']['id']}.json",d)
    for role in ROLES:
        for season in (2025,2026):
            write(f"boards/{role}-{season}.json",response(data,by_board[(role,season)],available,board=True))
    for pid,profile in sorted(profiles.items()):
        write(f"players/{pid}.json",profile)
        write(f"players/{pid}-summaries.json",response(data,by_player[pid],available))
    manifest={"status":"LOCAL_REVIEW_ONLY","publication_approved":False,"generated_at":data["generated_at"],
              "counts":EXPECTED,"players":len(profiles),"teams":len(teams),"reports":len(reports["records"]),
              "file_count":len(hashes),"bytes":sum((data_dir/p).stat().st_size for p in hashes),
              "sha256":hashes}
    write("review-manifest.json",manifest)
    # Hosting platforms must not index this local candidate if accidentally served.
    (out/"robots.txt").write_text("User-agent: *\nDisallow: /\n",encoding="utf-8")
    return {k:v for k,v in manifest.items() if k!="sha256"}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local-review-only",action="store_true",required=True)
    args=parser.parse_args()
    if OUTPUT.exists():
        parser.error(f"Review directory already exists: {OUTPUT}. Archive/remove it manually before rebuilding.")
    data=validate_candidate(json.loads(PREVIEW_PATH.read_text(encoding="utf-8")))
    reports=public_reports()
    with httpx.Client(timeout=30,trust_env=False,follow_redirects=False) as client:
        teams,details,summary=collect_rosters(client,reports)
    tmp=Path(tempfile.mkdtemp(prefix=".public-review-tmp-",dir=OUTPUT.parent))
    try:
        result=write_bundle(tmp,data,teams,details,summary,reports)
        tmp.rename(OUTPUT)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    print(json.dumps(result,indent=2))
    print("Local review only. Do not upload the generated files.")


if __name__=="__main__":
    main()

"""Re-fetch deterministic local player-season samples and verify saved summary parity."""
import argparse
import json

import httpx

from .dashboard_integration import local_base
from .dashboard_manifest import get
from .export_season_summaries import atomic, hitter, pitcher, public_preview
from .season_summaries import LOCAL_DATA, PRIVATE_PATH, PREVIEW_PATH, validate, key


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pitcher-url",default="http://127.0.0.1:8080")
    p.add_argument("--hitter-url",default="http://127.0.0.1:5000")
    p.add_argument("--sample-size",type=int,default=10)
    args=p.parse_args()
    if not 1<=args.sample_size<=100:
        p.error("Sample size must be 1–100 per role-season")
    data=validate(json.loads(PRIVATE_PATH.read_text(encoding="utf-8")),"private")
    candidate=validate(json.loads(PREVIEW_PATH.read_text(encoding="utf-8")),"public-preview")
    if candidate != public_preview(data):
        raise ValueError("Public candidate does not exactly match allowlisted private projection")
    bases={"pitcher":local_base(args.pitcher_url),"hitter":local_base(args.hitter_url)}
    mismatches=[]
    compared=0
    with httpx.Client(timeout=120,trust_env=False,follow_redirects=False) as client:
        for role in ("hitter","pitcher"):
            for year in (2025,2026):
                rows=sorted((r for r in data["records"] if r["role"]==role and r["season"]==year),key=key)
                n=min(args.sample_size,len(rows))
                for i in range(n):
                    row=rows[i*len(rows)//n]
                    endpoint=f"{role}s/{row['mlbam_id']}/"+("analysis" if role=="hitter" else "profile")
                    source=get(client,bases[role],endpoint,season=year)
                    actual=(hitter if role=="hitter" else pitcher)(row,source)
                    if actual!=row:
                        mismatches.append({"role":role,"season":year,"mlbam_id":row["mlbam_id"],
                          "fields":[k for k in row if row[k]!=actual[k]],
                          "metric_keys":[k for k in row["metrics"] if row["metrics"][k]!=actual["metrics"].get(k)]})
                    compared+=1
                print(f"{role} {year}: {n} source comparisons",flush=True)
    result={"status":"FAIL" if mismatches else "PASS","compared":compared,"mismatches":mismatches,
            "public_candidate_exact_projection":True,"scope":"Sample re-fetch and adapter replay, not an independent model recalculation"}
    atomic(LOCAL_DATA/"season_summary_parity.json",result)
    print(json.dumps(result,indent=2))
    if mismatches:
        raise SystemExit(1)


if __name__=="__main__":
    main()

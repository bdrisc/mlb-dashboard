"""Extract only the verified frozen 2027 projection from the existing hitter visual archive."""
import gzip
import hashlib
import json
import math
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
DIR=ROOT/"frontend/public-release"
SOURCE_SHA="b6682e512697d3281134acd484cdc2beb37ffa9b4c9a8d2bcd6eb49985a4bc0c"
def main():
    base=(DIR/"snapshot.json.gz").read_bytes()
    source=(DIR/"hitter-visuals.json.gz").read_bytes()
    if hashlib.sha256(source).hexdigest()!=SOURCE_SHA:raise ValueError("Source differs from verified hitter export")
    pkg=json.loads(gzip.decompress(base))
    s=json.loads(gzip.decompress(source))
    if s["base_sha256"]!=hashlib.sha256(base).hexdigest() or s["schema_version"]!=1 or s["authorization"]!="owner-directed-public-release" or s["third_party_clearance"]!="unverified":raise ValueError("Source metadata mismatch")
    covered={r["mlbam_id"] for r in json.loads(pkg["files"]["analytics.json"])["records"]}
    expected={f"{r['mlbam_id']}-{r['season']}":r for y in (2025,2026) for r in json.loads(pkg["files"][f"boards/hitter-{y}.json"])["records"] if r["mlbam_id"] not in covered}
    if set(expected)!=set(s["records"]):raise ValueError("Source population mismatch")
    out={};by_id={}
    for k,r in s["records"].items():
        e=expected[k]
        if any(r[f]!=e[f] for f in ("mlbam_id","season")) or r["pitch_rows"]!=e["metrics"]["count_pitches"]["value"]:raise ValueError("Source identity mismatch")
        v=r["projection_2027"]
        if v is not None and (type(v) not in (int,float) or not math.isfinite(v) or not 0<=v<=1):raise ValueError("Invalid projection")
        if r["mlbam_id"] in by_id and by_id[r["mlbam_id"]]!=v:raise ValueError("Forecast differs across seasons")
        by_id[r["mlbam_id"]]=v
        out[k]={f:r[f] for f in ("mlbam_id","season","pitch_rows","projection_2027")}
    s["records"]=out
    target=DIR/"projection-supplement.json.gz"
    tmp=target.with_suffix(".tmp");tmp.write_bytes(gzip.compress(json.dumps(s,separators=(",",":"),allow_nan=False).encode(),mtime=0));tmp.replace(target)
    print(json.dumps({"status":"PASS","records":len(out),"non_null_records":sum(r["projection_2027"] is not None for r in out.values()),"unique_projected_hitters":sum(v is not None for v in by_id.values()),"archive_bytes":target.stat().st_size,"archive_sha256":hashlib.sha256(target.read_bytes()).hexdigest()},indent=2))
if __name__=="__main__":main()

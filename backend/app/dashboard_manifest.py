"""Explicit local-only manifest generation and summary payload sizing.

Run from backend on the Windows host while both full local dashboards run.
No write operations on either upstream dashboard. Never use public services here.
"""
import argparse
import gzip
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import httpx

from .dashboard_integration import PRIVATE_DEFAULT, load_manifest, local_base


def get(client, base, endpoint, **params):
    response = client.get(base + "/api/v1/" + endpoint, params=params)
    response.raise_for_status()
    return response.json()


def collect(client, pitcher, hitter, seasons, sample_size=0):
    records = []
    measured = {}
    for season in seasons:
        for role, base, id_key in (("pitcher", pitcher, "mlb_id"), ("hitter", hitter, "mlbam_id")):
            rows = get(client, base, role + "s", season=season,
                       **({"limit": 3000} if role == "hitter" else {}))[role + "s"]
            if not rows or (role == "hitter" and len(rows) >= 3000):
                raise ValueError(f"Empty or possibly truncated {role} directory for {season}")
            # Prevent accidentally treating a public 50-player snapshot as full local data.
            if season in (2025, 2026) and len(rows) <= 50:
                raise ValueError(f"Expected full local {role} directory for {season}; found {len(rows)}")
            included = []
            for row in rows:
                pid = row[id_key]
                if season not in row["seasons"]:
                    raise ValueError("Upstream returned a mismatched season")
                if role == "hitter":
                    # Registry presence alone is not physical pitch coverage.
                    profile = get(client, base, f"hitters/{pid}/profile", season=season)
                    if profile["hitter"]["mlbam_id"] != pid or profile["season"] != season:
                        raise ValueError("Hitter profile identity mismatch")
                    if not profile["has_statcast_pitches"] or profile["pitch_count"] <= 0:
                        continue
                elif row["pitch_count"] <= 0:
                    continue
                included.append({"role": role, "mlbam_id": pid, "name": row["name"] or f"MLB ID {pid}", "season": season})
            if not included:
                raise ValueError(f"No pitch-backed {role} profiles for {season}")
            records.extend(included)
            if sample_size:
                # Deterministic ID-spaced sample, not a claim of precise total storage.
                ordered = sorted(included, key=lambda r: r["mlbam_id"])
                n = min(sample_size, len(ordered))
                samples = [ordered[(i * len(ordered)) // n] for i in range(n)]
                sizes = []
                for row in samples:
                    endpoint = f"{role}s/{row['mlbam_id']}/" + ("analysis" if role == "hitter" else "profile")
                    obj = get(client, base, endpoint, season=season)
                    raw = json.dumps(obj, separators=(",", ":"), allow_nan=False).encode("utf-8")
                    sizes.append((len(raw), len(gzip.compress(raw, mtime=0))))
                measured[f"{role}_{season}"] = {
                    "population": len(included), "sample": n,
                    "sample_raw_bytes": sum(s[0] for s in sizes),
                    "sample_gzip_bytes": sum(s[1] for s in sizes),
                    "estimated_raw_bytes": round(sum(s[0] for s in sizes) / n * len(included)),
                    "estimated_gzip_bytes": round(sum(s[1] for s in sizes) / n * len(included)),
                }
    return {"schema_version": 1, "edition": "private", "seasons": seasons,
            "source": "Local dashboard directories and pitch-backed hitter profiles; verified " +
                      datetime.now(timezone.utc).isoformat(),
            "records": records}, measured


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pitcher-url", default="http://127.0.0.1:8080")
    parser.add_argument("--hitter-url", default="http://127.0.0.1:8081")
    parser.add_argument("--seasons", nargs="+", type=int, default=[2025, 2026])
    parser.add_argument("--output", type=Path, default=PRIVATE_DEFAULT)
    parser.add_argument("--sample-size", type=int, default=0, help="Measure N unfiltered API payloads per role-season")
    args = parser.parse_args()
    if not 0 <= args.sample_size <= 100 or any(y not in (2025, 2026) for y in args.seasons):
        parser.error("Use audited seasons 2025/2026 and sample size 0–100")
    with httpx.Client(timeout=90, trust_env=False, follow_redirects=False) as client:
        manifest, sizes = collect(client, local_base(args.pitcher_url), local_base(args.hitter_url),
                                  sorted(set(args.seasons)), args.sample_size)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # Validate before atomic replacement. Preserve prior manifest on failure.
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.output.parent,
                                         delete=False) as stream:
            temp = Path(stream.name)
            json.dump(manifest, stream, ensure_ascii=False, indent=2)
        load_manifest(temp, "private")
        os.replace(temp, args.output)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)
    counts = {f"{r}_{s}": sum(x["role"] == r and x["season"] == s for x in manifest["records"])
              for r in ("hitter", "pitcher") for s in manifest["seasons"]}
    print(json.dumps({"status": "PASS", "counts": counts, "manifest_bytes": args.output.stat().st_size,
                      "summary_payload_estimates": sizes}, indent=2))


if __name__ == "__main__":
    main()

"""Offline audit of the local static review build, not a publication clearance."""
from __future__ import annotations

import gzip
import hashlib
import json
from collections import defaultdict
from pathlib import Path

from .build_public_review import (
    ROOT, OUTPUT, TEAM_KEYS, PLAYER_KEYS, SUMMARY_KEYS, make_profiles,
    public_reports, response, validate_candidate,
)
from .season_summaries import PREVIEW_PATH, available_metrics, counts, ROLES


def require(condition, message):
    if not condition:
        raise ValueError(message)


def audit(source, review, built, reports):
    """Verify all review JSON files against the manifest, built copies and source."""
    a, z = review / "review-data", built / "review-data"
    def read(path):
        return json.loads((z / path).read_text(encoding="utf-8"))
    manifest = read("review-manifest.json")
    require(manifest == json.loads((a / "review-manifest.json").read_text(encoding="utf-8")), "Manifest copy differs")
    require(manifest["status"] == "LOCAL_REVIEW_ONLY" and manifest["publication_approved"] is False, "Review boundary changed")
    hashes = manifest["sha256"]
    expected_files = set(hashes) | {"review-manifest.json"}
    for root in (a, z):
        require({p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()} == expected_files, "Unexpected or missing data file")
    total = 0
    max_bytes = 0
    for name, digest in hashes.items():
        require(not Path(name).is_absolute() and ".." not in Path(name).parts, "Invalid manifest path")
        raw = (z / name).read_bytes()
        require(hashlib.sha256(raw).hexdigest() == digest, "Built hash mismatch: " + name)
        require(raw == (a / name).read_bytes(), "Built copy differs: " + name)
        total += len(raw)
        max_bytes = max(max_bytes, len(raw))
    require(total == manifest["bytes"] and len(hashes) == manifest["file_count"], "Manifest totals mismatch")
    require(manifest["generated_at"] == source["generated_at"] and manifest["counts"] == counts(source["records"]), "Source coverage/date mismatch")
    require(read("analytics.json") == reports and manifest["reports"] == len(reports["records"]), "Public report cohort mismatch")
    teams = read("teams.json")["teams"]
    require(len(teams) == manifest["teams"] == 30 and len({t["id"] for t in teams}) == 30, "Team coverage mismatch")
    details = []
    for t in teams:
        d = read(f"teams/{t['id']}.json")
        require(set(t) == set(TEAM_KEYS) and set(d) == {"team","roster"} and d["team"] == t, "Team projection mismatch")
        require(len(d["roster"]) == (t["roster_count"] or 0) and len({p["id"] for p in d["roster"]}) == len(d["roster"]), "Roster count mismatch")
        require(all(set(p) == set(PLAYER_KEYS) for p in d["roster"]), "Unexpected roster field")
        details.append(d)
    summary = read("summary.json")
    require(set(summary) == set(SUMMARY_KEYS) and summary["teams"] == 30, "Directory summary mismatch")
    require(summary["teams_with_rosters"] == sum(t["roster_as_of"] is not None for t in teams), "Roster team total mismatch")
    require(summary["unique_rostered_players"] == len({p["id"] for d in details for p in d["roster"]}), "Roster player total mismatch")
    available = available_metrics(source["records"])
    by_player, by_board = defaultdict(list), defaultdict(list)
    for row in source["records"]:
        by_player[row["mlbam_id"]].append(row)
        by_board[row["role"],row["season"]].append(row)
    profiles = make_profiles(details, source["records"], reports["records"])
    require(len(profiles) == manifest["players"], "Profile count mismatch")
    paths = {"teams.json","summary.json","analytics.json"} | {f"teams/{t['id']}.json" for t in teams}
    board_sizes = {}
    for role in ROLES:
        for year in (2025,2026):
            name = f"boards/{role}-{year}.json"
            paths.add(name)
            require(read(name) == response(source,by_board[role,year],available,board=True), "Board source mismatch: " + name)
            raw = (z / name).read_bytes()
            board_sizes[f"{role}_{year}"] = {"rows":len(by_board[role,year]),"bytes":len(raw),"gzip_bytes":len(gzip.compress(raw,mtime=0))}
    max_profile_gzip = 0
    for pid, profile in profiles.items():
        name, stats = f"players/{pid}.json", f"players/{pid}-summaries.json"
        paths.update((name,stats))
        require(read(name) == profile, "Player identity/roster mismatch: " + name)
        require(read(stats) == response(source,by_player[pid],available), "Player summary source mismatch: " + stats)
        max_profile_gzip = max(max_profile_gzip,len(gzip.compress((z/stats).read_bytes(),mtime=0)))
    require(paths == set(hashes), "Unexpected manifest entries")
    require((built/"index.html").is_file() and (built/"robots.txt").read_text(encoding="utf-8") == "User-agent: *\nDisallow: /\n", "Missing review shell or robots file")
    require({p.name for p in built.iterdir()} <= {"index.html","assets","review-data","robots.txt"}, "Unexpected top-level build file")
    return {"status":"PASS","publication_approved":False,"source_counts":counts(source["records"]),
            "player_seasons_compared":len(source["records"]),"player_profiles_compared":len(profiles),
            "team_snapshots_checked":len(teams),"hosted_reports_checked":len(reports["records"]),
            "files_hash_verified":len(hashes),"data_bytes":total,"largest_data_file_bytes":max_bytes,
            "leaderboards":board_sizes,"largest_player_summary_gzip_bytes":max_profile_gzip,
            "scope":"Exact saved-snapshot projection and built-copy integrity; no upstream recalculation or independent live roster audit."}


def main():
    source = validate_candidate(json.loads(PREVIEW_PATH.read_text(encoding="utf-8")))
    result = audit(source, OUTPUT, ROOT/"frontend"/"dist-public-review", public_reports())
    print(json.dumps(result,indent=2))


if __name__ == "__main__":
    main()

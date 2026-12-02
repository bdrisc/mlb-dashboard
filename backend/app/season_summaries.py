"""Versioned, allowlisted season summary snapshots; no raw event or private note exports."""
from __future__ import annotations

import json
import math
import os
from functools import lru_cache
from pathlib import Path

from .dashboard_integration import edition, ROLES

LOCAL_DATA = Path(__file__).resolve().parents[1] / "local_data"
PRIVATE_PATH = LOCAL_DATA / "season_summaries.private.json"
PREVIEW_PATH = LOCAL_DATA / "season_summaries.public-preview.json"
# Approved public assets must be deliberately packaged separately in a later release.
PUBLIC_PATH = Path(__file__).with_name("public_season_summaries.json")
METRICS = json.loads(Path(__file__).with_name("season_metrics.json").read_text(encoding="utf-8"))
EXPECTED = {"hitter_2025": 673, "hitter_2026": 662, "pitcher_2025": 873, "pitcher_2026": 868}


def key(row):
    return row["role"], row["season"], row["mlbam_id"]


def counts(rows):
    return {k: sum(f"{r['role']}_{r['season']}" == k for r in rows) for k in EXPECTED}


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def validate(data, mode, expected=EXPECTED):
    if data["schema_version"] != 1 or data["edition"] != mode:
        raise ValueError("Summary edition/schema mismatch")
    if not isinstance(data["generated_at"], str) or not isinstance(data["records"], list):
        raise ValueError("Invalid snapshot metadata")
    seen = set()
    allowed = {role: {d["key"] for d in METRICS[role]} for role in ROLES}
    for row in data["records"]:
        if set(row) != {"role", "season", "mlbam_id", "name", "teams", "metrics", "arsenal"}:
            raise ValueError("Unexpected summary fields")
        role, year, pid = key(row)
        if role not in ROLES or year not in (2025, 2026) or type(pid) is not int or pid <= 0 or key(row) in seen:
            raise ValueError("Invalid/duplicate summary identity")
        if not isinstance(row["name"], str) or not row["name"].strip() or not isinstance(row["teams"], list) or not all(isinstance(t,str) for t in row["teams"]):
            raise ValueError("Invalid summary identity metadata")
        seen.add(key(row))
        if set(row["metrics"]) - allowed[role]:
            raise ValueError("Unknown metric")
        for cell in row["metrics"].values():
            if set(cell) - {"value", "status", "numerator", "denominator", "note", "source", "support", "eligible", "coverage", "interval", "raw_score"}:
                raise ValueError("Unexpected metric metadata")
            if cell["value"] is not None and not finite(cell["value"]):
                raise ValueError("Non-finite metric")
        for pitch in row["arsenal"]:
            if set(pitch) != set(ARSENAL_KEYS):
                raise ValueError("Unexpected arsenal fields")
            for k in ARSENAL_KEYS:
                if k in ("pitch_type", "pitch_name"):
                    if pitch[k] is not None and not isinstance(pitch[k], str):
                        raise ValueError("Invalid arsenal label")
                elif pitch[k] is not None and not finite(pitch[k]):
                    raise ValueError("Invalid arsenal metric")
        if role == "hitter" and row["arsenal"]:
            raise ValueError("Hitter cannot have pitcher arsenal")
        if not finite(row["metrics"]["count_pitches"]["value"]) or row["metrics"]["count_pitches"]["value"] <= 0:
            raise ValueError("No pitch-backed summary")
    if counts(data["records"]) != expected:
        raise ValueError(f"Summary coverage mismatch: {counts(data['records'])}")
    return data


ARSENAL_KEYS = ("pitch_type", "pitch_name", "pitch_count", "usage_pct", "avg_velocity",
                "horizontal_break", "vertical_break", "avg_spin", "whiff_pct",
                "stuff_plus", "location_plus", "pitching_plus", "run_value_per_100")


@lru_cache(maxsize=4)
def _read(path, mtime, size, mode):
    return validate(json.loads(Path(path).read_text(encoding="utf-8")), mode)


def snapshot():
    mode = edition()
    if mode == "private":
        path, expected_mode = PRIVATE_PATH, "private"
    elif os.getenv("HUB_PUBLIC_SUMMARY_PREVIEW") == "1":
        path, expected_mode = PREVIEW_PATH, "public-preview"
    else:
        path, expected_mode = PUBLIC_PATH, "public"
    try:
        st = path.stat()
        data = _read(str(path), st.st_mtime_ns, st.st_size, expected_mode)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    return data


def available_metrics(records):
    """League-wide availability, independent of player, team or workload filters."""
    present = {f"{r}_{y}": set() for r in ROLES for y in (2025, 2026)}
    for row in records:
        present[f"{row['role']}_{row['season']}"].update(
            k for k, c in row["metrics"].items() if c["value"] is not None)
    return {k: sorted(v) for k, v in present.items()}


def summary_response(role=None, season=None, player_id=None):
    data = snapshot()
    if data is None:
        return {"status": "unavailable", "edition": edition(), "generated_at": None, "records": [], "metrics": METRICS, "available_metrics": {}}
    rows = [r for r in data["records"] if (role is None or r["role"] == role)
            and (season is None or r["season"] == season)
            and (player_id is None or r["mlbam_id"] == player_id)]
    # Leaderboards do not need arsenal details or all cell metadata.
    if player_id is None:
        rows = [{**{k:v for k,v in r.items() if k not in ("metrics","arsenal")},
                 "metrics": {k: {"value": c["value"], "status": c["status"]} for k,c in r["metrics"].items()},
                 "arsenal": []} for r in rows]
    return {"status": "ready", "edition": data["edition"], "generated_at": data["generated_at"],
            "records": rows, "metrics": METRICS, "available_metrics": available_metrics(data["records"])}

"""Read-only Hub integration; never queries or copies raw pitch data."""
from __future__ import annotations

import json
import os
from pathlib import Path
from urllib.parse import urlencode, urlsplit

PUBLIC_MANIFEST = Path(__file__).with_name("public_dashboard_manifest.json")
PRIVATE_DEFAULT = Path(__file__).resolve().parents[1] / "local_data" / "dashboard_manifest.json"
PUBLIC_BASES = {
    "pitcher": "https://mlb-pitch-intelligence.onrender.com",
    "hitter": "https://mlb-hitter-dashboard-flask.onrender.com",
}
ROLES = ("hitter", "pitcher")


def edition():
    value = os.getenv("HUB_EDITION", "private")
    if value not in ("private", "public"):
        raise ValueError("HUB_EDITION must be public or private")
    return value


def local_base(value):
    url = urlsplit(value)
    if (url.scheme not in ("http", "https") or
            url.hostname not in ("127.0.0.1", "localhost", "::1") or
            url.username or url.password or url.path not in ("", "/") or
            url.query or url.fragment):
        raise ValueError("Private browser dashboard URLs must be loopback origins")
    return value.rstrip("/")


def load_manifest(path, mode):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if data["schema_version"] != 1 or data["edition"] != mode:
        raise ValueError("Manifest edition/schema mismatch")
    seen = set()
    if not isinstance(data["records"], list) or not isinstance(data["seasons"], list):
        raise ValueError("Invalid manifest")
    for row in data["records"]:
        role, player, season = row["role"], row["mlbam_id"], row["season"]
        key = (role, player, season)
        if (role not in ROLES or type(player) is not int or player <= 0 or
                type(season) is not int or season not in data["seasons"] or
                not isinstance(row["name"], str) or not row["name"].strip() or key in seen):
            raise ValueError("Invalid or duplicate player-season record")
        seen.add(key)
    if mode == "public" and (data["seasons"] != [2026] or
            any(sum(r["role"] == role for r in data["records"]) != 50 for role in ROLES)):
        raise ValueError("Public manifest must preserve 50/50 cohort")
    return data


def report_url(role, player, season, bases):
    page, key = ("/savant-card", "pitcher_id") if role == "pitcher" else ("/hitter-dashboard", "hitter_id")
    return bases[role] + page + "?" + urlencode({key: player, "season": season})


def coverage():
    mode = edition()
    if mode == "public":
        path, bases = PUBLIC_MANIFEST, PUBLIC_BASES
    else:
        path = Path(os.getenv("HUB_PRIVATE_MANIFEST", str(PRIVATE_DEFAULT)))
        bases = {
            "pitcher": local_base(os.getenv("HUB_PITCHER_BROWSER_URL", "http://127.0.0.1:8080")),
            "hitter": local_base(os.getenv("HUB_HITTER_BROWSER_URL", "http://127.0.0.1:8081")),
        }
    try:
        data = load_manifest(path, mode)
    except (OSError, ValueError, KeyError, TypeError):
        return {"edition": mode, "status": "unavailable", "records": [], "seasons": [],
                "source": "Coverage manifest missing or invalid; no availability inferred."}
    # Local embedding is explicit and cannot be enabled by public mode.
    embed = mode == "private" and os.getenv("HUB_PRIVATE_EMBED") == "1"
    # Build from allowlisted fields only. No raw manifest metadata or local paths exposed.
    return {
        "edition": mode, "status": "ready", "seasons": data["seasons"],
        "source": data["source"],
        "records": [{"role": r["role"], "mlbam_id": r["mlbam_id"], "name": r["name"],
                     "season": r["season"], "url": report_url(r["role"], r["mlbam_id"], r["season"], bases),
                     "embed_url": report_url(r["role"], r["mlbam_id"], r["season"], bases) + "&hub_embed=1" if embed else None}
                    for r in data["records"]],
    }

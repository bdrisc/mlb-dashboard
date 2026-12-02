import json

import httpx
import pytest

from app.dashboard_integration import coverage, load_manifest, local_base, PUBLIC_MANIFEST
from app.dashboard_manifest import collect


def test_public_cohort_and_urls(monkeypatch):
    monkeypatch.setenv("HUB_EDITION", "public")
    monkeypatch.setenv("HUB_PRIVATE_EMBED", "1")
    monkeypatch.setenv("HUB_PRIVATE_MANIFEST", "/does/not/exist")
    monkeypatch.setenv("HUB_HITTER_BROWSER_URL", "http://localhost:9999")
    result = coverage()
    assert result["status"] == "ready"
    for role in ("pitcher", "hitter"):
        rows = [r for r in result["records"] if r["role"] == role]
        assert len(rows) == 50
        assert all(r["embed_url"] is None for r in rows)
        assert len({r["mlbam_id"] for r in rows}) == 50
        assert all("https://" in r["url"] and "season=2026" in r["url"] for r in rows)


def test_private_missing_and_public_manifest_rejected(monkeypatch, tmp_path):
    monkeypatch.setenv("HUB_EDITION", "private")
    monkeypatch.setenv("HUB_PRIVATE_MANIFEST", str(tmp_path / "missing.json"))
    assert coverage()["status"] == "unavailable"
    monkeypatch.setenv("HUB_PRIVATE_MANIFEST", str(PUBLIC_MANIFEST))
    assert coverage()["records"] == []


def test_private_two_way_and_seasons(monkeypatch, tmp_path):
    manifest = {"schema_version": 1, "edition": "private", "seasons": [2025, 2026],
                "source": "test fixture", "records": [
                    {"role": "hitter", "mlbam_id": 123, "season": 2025, "name": "Player"},
                    {"role": "pitcher", "mlbam_id": 123, "season": 2026, "name": "Player"}]}
    path = tmp_path / "private.json"
    path.write_text(json.dumps(manifest))
    monkeypatch.setenv("HUB_EDITION", "private")
    monkeypatch.setenv("HUB_PRIVATE_MANIFEST", str(path))
    monkeypatch.setenv("HUB_HITTER_BROWSER_URL", "http://localhost:8081")
    result = coverage()
    assert len(result["records"]) == 2
    assert result["records"][0]["url"].endswith("hitter_id=123&season=2025")
    monkeypatch.setenv("HUB_PRIVATE_EMBED","1")
    assert coverage()["records"][0]["embed_url"].endswith("hitter_id=123&season=2025&hub_embed=1")
    monkeypatch.setenv("HUB_PRIVATE_EMBED","0")
    assert coverage()["records"][0]["embed_url"] is None
    manifest["records"].append(manifest["records"][0])
    path.write_text(json.dumps(manifest))
    with pytest.raises(ValueError):
        load_manifest(path, "private")


@pytest.mark.parametrize("url", ["https://example.com", "http://localhost@evil.com", "http://localhost/foo"])
def test_local_origin_only(url):
    with pytest.raises(ValueError):
        local_base(url)


def test_collector_rejects_public_size():
    def handler(request):
        return httpx.Response(200, json={"pitchers": [{"mlb_id": 1, "name": "P", "seasons": [2026], "pitch_count": 100}]})
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ValueError, match="full local"):
            collect(client, "http://localhost:8080", "http://localhost:8081", [2026])


def test_collector_excludes_registry_only_hitter():
    def handler(request):
        path = request.url.path
        if path.endswith("/pitchers"):
            return httpx.Response(200, json={"pitchers": [{"mlb_id": i, "name": str(i), "seasons": [2026], "pitch_count": 100} for i in range(1, 52)]})
        if path.endswith("/hitters"):
            return httpx.Response(200, json={"hitters": [{"mlbam_id": i, "name": str(i), "seasons": [2026]} for i in range(1, 52)]})
        pid = int(path.split("/")[-2])
        return httpx.Response(200, json={"hitter": {"mlbam_id": pid}, "season": 2026, "has_statcast_pitches": pid != 1, "pitch_count": 100 if pid != 1 else 0})
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        data, sizes = collect(client, "http://localhost:8080", "http://localhost:8081", [2026])
    assert len(data["records"]) == 101
    assert not sizes

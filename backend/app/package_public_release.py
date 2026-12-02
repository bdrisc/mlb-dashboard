"""Package only the audited static public projection, with explicit owner authorization.
This records a release decision, not third-party licensing clearance.
"""
from __future__ import annotations
import argparse
import gzip
import hashlib
import json
from pathlib import Path
from .audit_public_review import audit
from .build_public_review import ROOT, OUTPUT, public_reports, validate_candidate
from .season_summaries import PREVIEW_PATH

ARCHIVE = ROOT / "frontend" / "public-release" / "snapshot.json.gz"

def package():
    source = validate_candidate(json.loads(PREVIEW_PATH.read_text(encoding="utf-8")))
    built = ROOT / "frontend" / "dist-public-review"
    report = audit(source, OUTPUT, built, public_reports())
    review = OUTPUT / "review-data"
    manifest = json.loads((review / "review-manifest.json").read_text(encoding="utf-8"))
    files = {}
    for path in sorted(manifest["sha256"]):
        obj = json.loads((review / path).read_text(encoding="utf-8"))
        if path.startswith("boards/") or path.endswith("-summaries.json"):
            obj["edition"] = "public"
        if path == "analytics.json":
            obj["source"] = "Existing public workload-based report cohort."
        files[path] = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    info = {"schema_version": 1, "edition": "public", "generated_at": manifest["generated_at"],
            "counts": manifest["counts"], "players": manifest["players"], "teams": manifest["teams"],
            "reports": manifest["reports"], "file_count": len(files),
            "authorization": "owner-directed-public-release", "third_party_clearance": "unverified"}
    hashes = {p: hashlib.sha256(s.encode("utf-8")).hexdigest() for p,s in files.items()}
    payload = json.dumps({"info": info, "sha256": hashes, "files": files}, ensure_ascii=False,
                         separators=(",", ":"), allow_nan=False).encode("utf-8")
    ARCHIVE.parent.mkdir(parents=True, exist_ok=True)
    tmp = ARCHIVE.with_suffix(".tmp")
    tmp.write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
    tmp.replace(ARCHIVE)
    return {**info, "archive": str(ARCHIVE), "archive_bytes": ARCHIVE.stat().st_size,
            "archive_sha256": hashlib.sha256(ARCHIVE.read_bytes()).hexdigest(),
            "source_audit": report["status"]}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--authorize-public-release", action="store_true", required=True,
                        help="Explicitly choose publication of the audited aggregate projection; rights unverified.")
    parser.parse_args()
    print(json.dumps(package(), indent=2))

if __name__ == "__main__":
    main()

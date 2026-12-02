import json
import shutil

import pytest

from app.audit_public_review import audit
from app.build_public_review import write_bundle, public_reports


def test_full_static_copy_audit_and_tamper_detection(tmp_path):
    source={"generated_at":"test","records":[{"role":"hitter","season":2026,"mlbam_id":123,"name":"Test","teams":[],
        "metrics":{"count_pa":{"value":10,"status":"ok","source":"test"}},"arsenal":[]}]}
    teams=[{"id":i,"name":str(i),"abbreviation":str(i),"league":"AL","division":"AL East",
            "roster_count":None,"roster_as_of":None,"roster_fetched_at":None,"roster_type":None} for i in range(1,31)]
    summary={"teams":30,"teams_with_rosters":0,"unique_rostered_players":0,"last_roster_sync_at":None,"roster_type":"40Man"}
    reports=public_reports()
    review,built=tmp_path/"review",tmp_path/"built"
    write_bundle(review,source,teams,[{"team":t,"roster":[]} for t in teams],summary,reports)
    manifest_path=review/"review-data"/"review-manifest.json"
    manifest=json.loads(manifest_path.read_text())
    from app.season_summaries import counts
    manifest["counts"]=counts(source["records"])
    manifest_path.write_text(json.dumps(manifest))
    shutil.copytree(review,built)
    (built/"index.html").write_text("<html></html>")
    result=audit(source,review,built,reports)
    assert result["status"]=="PASS"
    assert result["player_seasons_compared"]==1
    assert result["hosted_reports_checked"]==100
    (built/"review-data"/"boards"/"hitter-2026.json").write_text("{}")
    with pytest.raises(ValueError,match="hash mismatch"):
        audit(source,review,built,reports)

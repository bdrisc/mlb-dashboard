import os
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload
from .db import get_session
from .dashboard_integration import coverage as dashboard_coverage
from .season_summaries import summary_response
from .models import Player, RosterEntry, RosterSnapshot, Team

app = FastAPI(title='my-mlb-hub API', version='0.1.0', description='MLB team and player directory')
origins = [x.strip() for x in os.getenv('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',') if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False,
                   allow_methods=['GET'], allow_headers=['*'])


def serialize_team(t: Team, snapshot: RosterSnapshot | None = None):
    return {'id': t.id, 'name': t.name, 'abbreviation': t.abbreviation,
            'league': t.league, 'division': t.division,
            'roster_count': len(snapshot.entries) if snapshot else None,
            'roster_as_of': snapshot.as_of.isoformat() if snapshot else None,
            'roster_fetched_at': snapshot.fetched_at.isoformat() if snapshot else None,
            'roster_type': snapshot.roster_type if snapshot else None}


def latest_snapshots(db: Session, roster_type: str = '40Man') -> dict[int, RosterSnapshot]:
    # 30 teams: simple ordered snapshots, selecting only the latest for each team.
    latest_ids = db.execute(
        select(RosterSnapshot.team_id, func.max(RosterSnapshot.id))
        .where(RosterSnapshot.roster_type == roster_type)
        .group_by(RosterSnapshot.team_id)
    ).all()
    if not latest_ids:
        return {}
    ids = [sid for _, sid in latest_ids]
    snapshots = db.scalars(select(RosterSnapshot).options(selectinload(RosterSnapshot.entries))
                           .where(RosterSnapshot.id.in_(ids))).all()
    return {s.team_id: s for s in snapshots}


@app.get('/api/health')
def health():
    return {'status': 'ok', 'version': '0.1.0'}


@app.get('/api/teams')
def list_teams(db: Session = Depends(get_session)):
    teams = db.scalars(select(Team).order_by(Team.name)).all()
    latest = latest_snapshots(db)
    return {'teams': [serialize_team(t, latest.get(t.id)) for t in teams]}


@app.get('/api/summary')
def summary(db: Session = Depends(get_session)):
    latest = latest_snapshots(db)
    player_ids = {entry.player_id for s in latest.values() for entry in s.entries}
    dates = [s.fetched_at for s in latest.values()]
    return {'teams': db.scalar(select(func.count(Team.id))) or 0,
            'teams_with_rosters': len(latest), 'unique_rostered_players': len(player_ids),
            'last_roster_sync_at': max(dates).isoformat() if dates else None,
            'roster_type': '40Man'}


@app.get('/api/teams/{team_id}')
def team_detail(team_id: int, db: Session = Depends(get_session)):
    team = db.get(Team, team_id)
    if team is None:
        raise HTTPException(404, 'Team not found')
    snapshot = latest_snapshots(db).get(team_id)
    roster = []
    if snapshot:
        roster = [{'id': e.player.id, 'full_name': e.player.full_name,
                   'position': e.position, 'position_type': e.position_type,
                   'bats': e.player.bats, 'throws': e.player.throws,
                   'status': e.status, 'jersey_number': e.jersey_number}
                  for e in sorted(snapshot.entries, key=lambda x: x.player.full_name)]
    return {'team': serialize_team(team, snapshot), 'roster': roster}


@app.get('/api/analytics')
def analytics():
    return dashboard_coverage()


@app.get('/api/season-summaries')
def season_summaries(role: str, season: int):
    if role not in ('hitter', 'pitcher') or season not in (2025, 2026):
        raise HTTPException(400, 'Choose hitter/pitcher and season 2025/2026')
    return summary_response(role=role, season=season)


@app.get('/api/players/{player_id}/season-summaries')
def player_season_summaries(player_id: int):
    return summary_response(player_id=player_id)


@app.get('/api/players/{player_id}')
def player_detail(player_id: int, db: Session = Depends(get_session)):
    player = db.get(Player, player_id)
    if player is None:
        matching = [r for r in dashboard_coverage()["records"] if r["mlbam_id"] == player_id]
        if not matching:
            matching = summary_response(player_id=player_id)["records"]
        if not matching:
            raise HTTPException(404, 'Player not found')
        return {"player": {"id": player_id, "full_name": matching[0]["name"],
                           "bats": None, "throws": None, "primary_position": None, "position_type": None},
                "current_rosters": [], "roster_history": []}
    latest = latest_snapshots(db)
    history = db.execute(
        select(RosterEntry, RosterSnapshot, Team)
        .join(RosterSnapshot, RosterEntry.snapshot_id == RosterSnapshot.id)
        .join(Team, Team.id == RosterSnapshot.team_id)
        .where(RosterEntry.player_id == player_id)
        .order_by(RosterSnapshot.fetched_at.desc(), RosterSnapshot.id.desc())
        .limit(100)
    ).all()
    appearances = [{'team_id': t.id, 'team_name': t.name,
                    'roster_type': s.roster_type, 'as_of': s.as_of.isoformat(),
                    'fetched_at': s.fetched_at.isoformat(),
                    'position': e.position, 'status': e.status,
                    'is_latest_snapshot': latest.get(t.id) is not None and latest[t.id].id == s.id}
                   for e, s, t in history]
    current = [a for a in appearances if a['is_latest_snapshot'] and a['roster_type'] == '40Man']
    return {'player': {'id': player.id, 'full_name': player.full_name,
                       'bats': player.bats, 'throws': player.throws,
                       'primary_position': player.primary_position,
                       'position_type': player.position_type},
            'current_rosters': current, 'roster_history': appearances}

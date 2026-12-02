"""Explicit, auditable imports. External requests never occur in read-only API routes."""
import logging
import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session
from .models import Player, RosterEntry, RosterSnapshot, Team
from .seed import DIVISION_IDS, TEAMS

log = logging.getLogger(__name__)
BASE_URL = 'https://statsapi.mlb.com/api/v1'
EASTERN = ZoneInfo('America/New_York')
PERSON_BATCH_SIZE = 40


def seed_teams(db: Session) -> int:
    created = 0
    for team_id, name, abbrev, league, division in TEAMS:
        if db.get(Team, team_id) is None:
            db.add(Team(id=team_id, name=name, abbreviation=abbrev, league=league, division=division))
            created += 1
    db.commit()
    return created


def get_json(client: httpx.Client, url: str, params: dict | None = None) -> dict:
    for attempt in range(3):
        try:
            response = client.get(url, params=params)
            response.raise_for_status()
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError('Unexpected non-object response from MLB Stats API')
            return data
        except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError) as exc:
            retry = not isinstance(exc, httpx.HTTPStatusError) or exc.response.status_code in (429, 500, 502, 503, 504)
            if not retry or attempt == 2:
                raise
            log.warning('MLB request failed (%s); retrying', exc)
            time.sleep(0.5 * (attempt + 1))
    raise RuntimeError('Unreachable')


def sync_teams(db: Session, client: httpx.Client, season: int = 2026) -> int:
    payload = get_json(client, '/teams', {'sportId': 1, 'season': season})
    teams = [t for t in payload.get('teams', []) if t.get('league', {}).get('id') in (103, 104)]
    ids = {t['id'] for t in teams}
    if len(teams) != 30 or len(ids) != 30:
        raise ValueError(f'Expected 30 unique major-league teams; got {len(teams)}')
    now = datetime.now(timezone.utc)
    for item in teams:
        division = DIVISION_IDS.get(item.get('division', {}).get('id'))
        if not division:
            raise ValueError(f'Unknown division for {item.get("name")}')
        team = db.get(Team, item['id'])
        if team is None:
            team = Team(id=item['id'])
            db.add(team)
        team.name = item['name']
        team.abbreviation = item.get('abbreviation') or item.get('teamCode', '').upper()
        team.league = 'American League' if item['league']['id'] == 103 else 'National League'
        team.division = division
        team.updated_at = now
    db.commit()
    return len(teams)



def get_people(client: httpx.Client, player_ids: list[int]) -> dict[int, dict]:
    if not player_ids:
        return {}
    payload = get_json(client, '/people', {'personIds': ','.join(map(str, player_ids))})
    people = payload.get('people')
    if not isinstance(people, list):
        raise ValueError('Invalid player details response from MLB Stats API')
    expected = set(player_ids)
    found = {p['id']: p for p in people if isinstance(p, dict) and p.get('id') in expected}
    missing = expected - set(found)
    if missing:
        log.warning('Player details missing for %s MLBAM IDs: %s', len(missing), sorted(missing))
    return found


def apply_player_details(player: Player, person: dict) -> None:
    player.full_name = person.get('fullName') or player.full_name
    player.bats = (person.get('batSide') or {}).get('code') or player.bats
    player.throws = (person.get('pitchHand') or {}).get('code') or player.throws
    pos = person.get('primaryPosition') or {}
    player.primary_position = pos.get('abbreviation') or player.primary_position
    player.position_type = pos.get('type') or player.position_type


def sync_player_details(db: Session, client: httpx.Client) -> dict:
    """Backfill profiles without creating extra roster-history entries."""
    ids = db.scalars(select(Player.id).order_by(Player.id)).all()
    updated = 0
    missing = 0
    failures = {}
    for offset in range(0, len(ids), PERSON_BATCH_SIZE):
        batch = ids[offset:offset + PERSON_BATCH_SIZE]
        try:
            profiles = get_people(client, batch)
            now = datetime.now(timezone.utc)
            for pid, person in profiles.items():
                player = db.get(Player, pid)
                apply_player_details(player, person)
                player.last_seen_at = now
            db.commit()
            updated += len(profiles)
            missing += len(batch) - len(profiles)
        except Exception as exc:
            db.rollback()
            failures[f'{offset + 1}-{offset + len(batch)}'] = str(exc)
            log.error('Player details batch %s failed: %s', offset // PERSON_BATCH_SIZE + 1, exc)
    return {'players_requested': len(ids), 'players_updated': updated,
            'players_missing': missing, 'failures': failures}


def sync_roster(db: Session, client: httpx.Client, team_id: int, roster_type: str = '40Man') -> int:
    if db.get(Team, team_id) is None:
        raise ValueError(f'Team {team_id} not found. Seed/sync teams first.')
    payload = get_json(client, f'/teams/{team_id}/roster', {'rosterType': roster_type})
    rows = payload.get('roster')
    if not isinstance(rows, list) or not rows:
        raise ValueError(f'Empty/invalid {roster_type} roster for {team_id}; snapshot not recorded')
    player_ids = [r['person']['id'] for r in rows]
    if len(player_ids) != len(set(player_ids)):
        raise ValueError(f'Duplicate player IDs in {team_id} roster; snapshot not recorded')
    # The roster response contains only abbreviated player identities.
    # The bulk people endpoint supplies full bat/throw handedness profiles.
    try:
        profiles = get_people(client, player_ids)
    except (httpx.HTTPError, ValueError) as exc:
        log.warning('Team %s details unavailable; retaining valid roster data: %s', team_id, exc)
        profiles = {}
    now = datetime.now(timezone.utc)
    snap = RosterSnapshot(team_id=team_id, roster_type=roster_type,
                          as_of=now.astimezone(EASTERN).date(), fetched_at=now)
    db.add(snap)
    for row in rows:
        person = row['person']
        pid = person['id']
        player = db.get(Player, pid)
        if player is None:
            player = Player(id=pid, full_name=person['fullName'])
            db.add(player)
        apply_player_details(player, person)
        if pid in profiles:
            apply_player_details(player, profiles[pid])
        pos = row.get('position') or person.get('primaryPosition') or {}
        player.primary_position = pos.get('abbreviation') or player.primary_position
        player.position_type = pos.get('type') or player.position_type
        player.last_seen_at = now
        db.add(RosterEntry(snapshot=snap, player=player,
                           position=pos.get('abbreviation'), position_type=pos.get('type'),
                           jersey_number=row.get('jerseyNumber'),
                           status=(row.get('status') or {}).get('description')))
    db.commit()
    return len(rows)


def sync_all(db: Session, client: httpx.Client, season: int = 2026) -> dict:
    seed_teams(db)
    team_count = sync_teams(db, client, season=season)
    successes = {}
    failures = {}
    for (team_id,) in db.execute(select(Team.id).order_by(Team.id)):
        try:
            successes[team_id] = sync_roster(db, client, team_id)
            log.info('Team %s: %s players', team_id, successes[team_id])
        except Exception as exc:
            db.rollback()
            failures[team_id] = str(exc)
            log.error('Team %s roster failed: %s', team_id, exc)
    return {'teams': team_count, 'rosters_updated': len(successes), 'players_imported': sum(successes.values()), 'failures': failures}

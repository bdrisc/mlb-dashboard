from datetime import date, timezone
from zoneinfo import ZoneInfo
import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.api import app
from app.db import Base, get_session
from app.models import Player, RosterEntry, RosterSnapshot, Team
from app.seed import TEAMS
from app.sync import seed_teams, sync_player_details, sync_roster, sync_teams


@pytest.fixture
def db():
    engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        yield session
    engine.dispose()


@pytest.fixture
def api_client(db):
    def override():
        yield db
    app.dependency_overrides[get_session] = override
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def mock_client(payloads):
    def handler(request):
        key = request.url.path
        if key not in payloads:
            return httpx.Response(404, json={'message': 'not found'})
        return httpx.Response(200, json=payloads[key])
    return httpx.Client(base_url='https://statsapi.mlb.com/api/v1', transport=httpx.MockTransport(handler))


def player_row(pid, name, pos='P', pos_type='Pitcher'):
    return {'person': {'id': pid, 'fullName': name},
            'position': {'abbreviation': pos, 'type': pos_type},
            'status': {'description': 'Active'}, 'jerseyNumber': '24'}


def test_seed_directory_and_empty_roster(db, api_client):
    assert seed_teams(db) == 30
    assert seed_teams(db) == 0
    teams = api_client.get('/api/teams')
    assert teams.status_code == 200
    assert len(teams.json()['teams']) == 30
    assert teams.json()['teams'][0]['roster_count'] is None
    assert api_client.get('/api/summary').json() == {
        'teams': 30, 'teams_with_rosters': 0,
        'unique_rostered_players': 0,
        'last_roster_sync_at': None, 'roster_type': '40Man',
    }
    empty = api_client.get('/api/teams/111').json()
    assert empty['team']['name'] == 'Boston Red Sox'
    assert empty['roster'] == []
    assert api_client.get('/api/teams/9999').status_code == 404
    assert api_client.get('/api/players/123').status_code == 404


def test_roster_snapshot_history_and_player_identity(db, api_client):
    seed_teams(db)
    responses = {'/api/v1/teams/111/roster': {
        'roster': [player_row(1001, 'Test Pitcher'), player_row(1002, 'Test Hitter', 'SS', 'Infielder')]}}
    with mock_client(responses) as client:
        assert sync_roster(db, client, 111) == 2
    assert api_client.get('/api/summary').json()['unique_rostered_players'] == 2
    details = api_client.get('/api/teams/111').json()
    assert details['team']['roster_type'] == '40Man'
    assert details['team']['roster_count'] == 2
    assert [p['full_name'] for p in details['roster']] == ['Test Hitter', 'Test Pitcher']
    assert api_client.get('/api/players/1001').json()['current_rosters'][0]['team_id'] == 111

    # Next day or same-day sync: a different roster, same permanent MLBAM player IDs.
    responses['/api/v1/teams/111/roster']['roster'] = [player_row(1002, 'Test Hitter', 'SS', 'Infielder')]
    with mock_client(responses) as client:
        assert sync_roster(db, client, 111) == 1
    assert db.scalar(select(func.count(RosterSnapshot.id))) == 2
    assert db.scalar(select(func.count(RosterEntry.id))) == 3
    assert db.scalar(select(func.count(Player.id))) == 2
    assert api_client.get('/api/summary').json()['unique_rostered_players'] == 1
    pitcher = api_client.get('/api/players/1001').json()
    assert pitcher['current_rosters'] == []
    assert len(pitcher['roster_history']) == 1
    hitter = api_client.get('/api/players/1002').json()
    assert len(hitter['roster_history']) == 2
    assert len(hitter['current_rosters']) == 1


def test_bad_roster_does_not_erase_last_good_snapshot(db, api_client):
    seed_teams(db)
    with mock_client({'/api/v1/teams/111/roster': {'roster': [player_row(1001, 'Test Pitcher')]}}) as client:
        sync_roster(db, client, 111)
    with mock_client({'/api/v1/teams/111/roster': {'roster': []}}) as client:
        with pytest.raises(ValueError, match='Empty/invalid'):
            sync_roster(db, client, 111)
    assert db.scalar(select(func.count(RosterSnapshot.id))) == 1
    assert api_client.get('/api/teams/111').json()['team']['roster_count'] == 1


def test_live_team_sync_preserves_mlb_ids(db):
    seed_teams(db)
    div_ids = {'AL East': 201, 'AL Central': 202, 'AL West': 200,
               'NL East': 204, 'NL Central': 205, 'NL West': 203}
    teams = [{'id': tid, 'name': name, 'abbreviation': abb,
              'league': {'id': 103 if league == 'American League' else 104},
              'division': {'id': div_ids[division]}}
             for tid, name, abb, league, division in TEAMS]
    with mock_client({'/api/v1/teams': {'teams': teams}}) as client:
        assert sync_teams(db, client) == 30
    assert db.get(Team, 111).name == 'Boston Red Sox'
    assert db.get(Team, 133).name == 'Athletics'


def test_profile_enrichment_and_backfill_without_new_snapshot(db, api_client):
    seed_teams(db)
    rows = [player_row(1001, 'Test Pitcher'), player_row(1002, 'Test Hitter', 'C', 'Catcher')]
    people = [
        {'id': 1001, 'fullName': 'Test Pitcher', 'batSide': {'code': 'L'},
         'pitchHand': {'code': 'R'}, 'primaryPosition': {'abbreviation': 'P', 'type': 'Pitcher'}},
        {'id': 1002, 'fullName': 'Test Hitter', 'batSide': {'code': 'S'},
         'pitchHand': {'code': 'R'}, 'primaryPosition': {'abbreviation': 'C', 'type': 'Catcher'}},
    ]
    with mock_client({'/api/v1/teams/111/roster': {'roster': rows},
                      '/api/v1/people': {'people': people}}) as client:
        assert sync_roster(db, client, 111) == 2
    batter = api_client.get('/api/players/1002').json()['player']
    assert batter['bats'] == 'S'
    assert batter['throws'] == 'R'
    original_count = db.scalar(select(func.count(RosterSnapshot.id)))
    assert original_count == 1
    snapshot = db.scalars(select(RosterSnapshot)).one()
    assert snapshot.as_of == snapshot.fetched_at.astimezone(ZoneInfo('America/New_York')).date()
    with mock_client({'/api/v1/people': {'people': [dict(people[1], batSide={'code': 'R'})]}}) as client:
        result = sync_player_details(db, client)
    assert result == {'players_requested': 2, 'players_updated': 1,
                      'players_missing': 1, 'failures': {}}
    assert api_client.get('/api/players/1002').json()['player']['bats'] == 'R'
    assert api_client.get('/api/players/1001').json()['player']['bats'] == 'L'
    assert db.scalar(select(func.count(RosterSnapshot.id))) == original_count


def test_missing_player_details_still_preserves_roster(db, api_client):
    seed_teams(db)
    with mock_client({'/api/v1/teams/111/roster': {'roster': [player_row(1001, 'Test Pitcher')]}}) as client:
        assert sync_roster(db, client, 111) == 1
    assert api_client.get('/api/teams/111').json()['team']['roster_count'] == 1

import argparse
import json
import logging
import sys
import httpx
from alembic import command
from alembic.config import Config
from .db import session_factory
from .sync import seed_teams, sync_all, sync_player_details, sync_roster, sync_teams


def main():
    parser = argparse.ArgumentParser(description='my-mlb-hub administration tools')
    parser.add_argument('action', choices=['init-db', 'seed', 'sync-teams', 'sync-all', 'sync-roster', 'sync-player-details'])
    parser.add_argument('--team-id', type=int)
    parser.add_argument('--season', type=int, default=2026)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format='%(levelname)s %(message)s')
    if args.action == 'init-db':
        command.upgrade(Config('alembic.ini'), 'head')
        print('Database migrations applied')
        return
    with session_factory()() as db:
        if args.action == 'seed':
            result = {'seeded_teams': seed_teams(db)}
        else:
            with httpx.Client(base_url='https://statsapi.mlb.com/api/v1', timeout=20,
                              headers={'User-Agent': 'my-mlb-hub/0.1'}) as client:
                if args.action == 'sync-player-details':
                    result = sync_player_details(db, client)
                elif args.action == 'sync-teams':
                    result = {'teams': sync_teams(db, client, args.season)}
                elif args.action == 'sync-roster':
                    if not args.team_id:
                        parser.error('--team-id is required for sync-roster')
                    result = {'team_id': args.team_id, 'players': sync_roster(db, client, args.team_id)}
                else:
                    result = sync_all(db, client, args.season)
        print(json.dumps(result, indent=2))
        if result.get('failures'):
            sys.exit(1)


if __name__ == '__main__':
    main()

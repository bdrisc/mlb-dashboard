# MLB Dashboard

A centralized baseball analytics and player evaluation platform that brings organization directories, player profiles, statistical leaderboards, advanced hitting and pitching analysis, and pitch-level video scouting into one workspace.

**[Live application](https://my-mlb-hub.onrender.com)**

## Features

- Browse all 30 MLB organizations and dated 40-man roster snapshots.
- Explore 2025 and 2026 hitting and pitching statistics using sortable, configurable league-wide leaderboards.
- View player profiles with advanced contact, plate discipline, bat tracking, pitch quality, arsenal and split metrics.
- Access integrated detailed hitter and pitcher reports, including interactive filters, visualizations and pitch-level video where supported.
- Explore custom player-development metrics and 2027 wOBA projections where available.

The deployed edition contains 3,076 player-season summaries (1,335 hitter-seasons and 1,741 pitcher-seasons) and 100 detailed hosted reports (50 hitters and 50 pitchers). The full local edition uses separate data sources and is not included in this public repository.

## Architecture

```text
React + TypeScript + Vite
        |
        +-- FastAPI read-only API --> SQLAlchemy / PostgreSQL
        |                            Dated roster snapshots and player identity
        |
        +-- Static release adapter --> Validated, versioned aggregate JSON
        |
        +-- Report workspace -------> Existing hitter / pitcher dashboard services
```

The Hub reuses existing statistical engines rather than duplicating their formulas. Stable MLBAM player IDs and season keys join the directory, summary exports and report coverage. Public and local modes use separate manifests and strict origin checks for embedded reports. Release validators check identity, coverage, allowed fields, hashes and archive-to-build parity.

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | FastAPI, SQLAlchemy, Alembic |
| Database | PostgreSQL; SQLite for tests and development |
| Deployment | Docker, Render static site and hosted report services |
| Quality | pytest, Node test runner, TypeScript build, GitHub Actions |

## Run the source-only demo

Node.js 22+ and npm are recommended. This build includes the report directory and links to existing hosted detailed reports, not the full statistical dataset.

```bash
cd frontend
npm install
npm run build -- --mode public-reports
npm run preview -- --mode public-reports --host 127.0.0.1 --port 5178 --strictPort
```

Open `http://127.0.0.1:5178`. Reports use standalone links from local preview rather than production-only framing.

For the local API and organization directory, Docker Desktop or Docker Engine with Compose is required:

```bash
docker compose up --build -d
docker compose run --rm api python -m app.cli seed
```

Open `http://localhost:5174`. The database starts with the bundled team directory; roster and season-summary views remain empty or unavailable until appropriate local data is supplied. The detailed private reports require the separate local hitter/pitcher engines and coverage manifest. The hosted full release cannot be reproduced from this source-only copy without its separate approved data package.

## Tests

```bash
cd backend
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

```bash
cd frontend
npm install
node --experimental-strip-types --test tests/*.test.mjs
npm run build
```

CI also tests the report-only build, isolated review mode with a synthetic fixture, and the full-release build's refusal to run without an archive. Synthetic fixtures live in the test suite; real production data archives are intentionally omitted.

## Related projects

- [MLB Hitter Dashboard](https://github.com/bdrisc/mlb-hitter-dashboard-flask)
- [MLB Pitcher Dashboard](https://github.com/bdrisc/mlb-pitcher-dashboard-flask)
- [2027 wOBA Projection Model](https://github.com/bdrisc/mlb-woba-projection)
- [Batted Ball Explorer](https://github.com/bdrisc/batted-ball-explorer)

## Data and scope

The live application uses MLB Stats API, Baseball Savant, FanGraphs and original analytical models. This independent portfolio project is not affiliated with MLB or those providers. Public source code does not grant rights to third-party data, video or trademarks. The production statistical archives, private snapshots, credentials, research notes and original Git history are not part of this repository. The report directory retains public player identifiers and report links; no raw pitch-level data or video is bundled. No open-source license is asserted here.

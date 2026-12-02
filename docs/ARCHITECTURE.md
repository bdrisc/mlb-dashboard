# Architecture

The Hub owns organization navigation, stable MLBAM player identity, dated roster membership, and presentation of season summaries. Existing hitter and pitcher engines remain independent.

- `backend/app/models.py` and `backend/alembic/`: relational schema and migrations; roster membership is a dated association rather than a mutable player team field.
- `backend/app/api.py`: read-only API for teams, players, summaries and report coverage.
- `backend/app/sync.py`: administrative roster ingestion; stored timestamps identify the snapshot date. No public refresh endpoint.
- `backend/app/export_season_summaries.py`: maps local engine responses to allowlisted metric definitions and coverage metadata.
- `frontend/src/SeasonStats.tsx`, `SummaryDashboard.tsx`, and `Fallback*`: shared summaries, leaderboards and specialized presentation.
- `frontend/src/ReportWorkspace.tsx`, `publicEmbed.ts`, and `backend/app/local_dashboard_embed.py`: full report integration, with explicit origin and coverage boundaries.
- `frontend/scripts/`: release archive and supplement validators. Production payloads are not distributed here.

The deployed public edition is a static build; the private local edition uses a loopback-only Docker Compose API and separate local Flask engines. Missing or unsupported statistics remain null rather than becoming zero. Full-season pitcher xwOBA uses audited published references in the source engine, while filtered values retain their own scoring scope. The Hub consumes that source rather than recomputing it.

Tests include synthetic API and release fixtures, manifest parity, isolated build modes, leaderboards and embedding policy. See the README for commands and data limitations.

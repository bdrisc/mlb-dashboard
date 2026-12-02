"""Normalize stored roster snapshot dates to America/New_York."""
from datetime import timezone
from zoneinfo import ZoneInfo
from alembic import op
import sqlalchemy as sa

revision = '0002_roster_dates_eastern'
down_revision = '0001_initial'
branch_labels = None
depends_on = None


def upgrade():
    # Existing snapshots used the UTC date; the interface displays Eastern dates.
    # Recompute the calendar date from the original, preserved fetch timestamp.
    table = sa.table('roster_snapshots',
                     sa.column('id', sa.Integer()),
                     sa.column('as_of', sa.Date()),
                     sa.column('fetched_at', sa.DateTime(timezone=True)))
    connection = op.get_bind()
    for row in connection.execute(sa.select(table.c.id, table.c.fetched_at)):
        stamp = row.fetched_at
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        eastern_date = stamp.astimezone(ZoneInfo('America/New_York')).date()
        connection.execute(table.update().where(table.c.id == row.id).values(as_of=eastern_date))


def downgrade():
    # Original calendar dates cannot be reconstructed without changing history.
    pass

"""Initial team, player and historical 40-man roster snapshot schema."""
from alembic import op
import sqlalchemy as sa

revision = '0001_initial'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('teams',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('abbreviation', sa.String(10), nullable=False),
        sa.Column('league', sa.String(60), nullable=False),
        sa.Column('division', sa.String(30), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True)))
    op.create_table('players',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('full_name', sa.String(130), nullable=False),
        sa.Column('bats', sa.String(2)),
        sa.Column('throws', sa.String(2)),
        sa.Column('primary_position', sa.String(12)),
        sa.Column('position_type', sa.String(30)),
        sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=False))
    op.create_table('roster_snapshots',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('team_id', sa.Integer(), sa.ForeignKey('teams.id'), nullable=False),
        sa.Column('roster_type', sa.String(30), nullable=False),
        sa.Column('as_of', sa.Date(), nullable=False),
        sa.Column('fetched_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('source', sa.String(100), nullable=False))
    op.create_index('ix_roster_snapshot_latest', 'roster_snapshots',
                    ['team_id', 'roster_type', 'fetched_at'])
    op.create_table('roster_entries',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('snapshot_id', sa.Integer(), sa.ForeignKey('roster_snapshots.id'), nullable=False),
        sa.Column('player_id', sa.Integer(), sa.ForeignKey('players.id'), nullable=False),
        sa.Column('position', sa.String(15)),
        sa.Column('position_type', sa.String(30)),
        sa.Column('jersey_number', sa.String(8)),
        sa.Column('status', sa.String(80)),
        sa.UniqueConstraint('snapshot_id', 'player_id', name='uq_roster_entry_player'))
    op.create_index('ix_roster_entries_player', 'roster_entries', ['player_id'])


def downgrade():
    op.drop_index('ix_roster_entries_player', table_name='roster_entries')
    op.drop_table('roster_entries')
    op.drop_index('ix_roster_snapshot_latest', table_name='roster_snapshots')
    op.drop_table('roster_snapshots')
    op.drop_table('players')
    op.drop_table('teams')

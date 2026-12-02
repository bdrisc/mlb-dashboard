"""Player IDs are MLBAM IDs; rosters are time-stamped source snapshots."""
from datetime import date, datetime, timezone
from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Team(Base):
    __tablename__ = 'teams'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)  # MLB team id
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    abbreviation: Mapped[str] = mapped_column(String(10), nullable=False)
    league: Mapped[str] = mapped_column(String(60), nullable=False)
    division: Mapped[str] = mapped_column(String(30), nullable=False)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    snapshots: Mapped[list['RosterSnapshot']] = relationship(back_populates='team')


class Player(Base):
    __tablename__ = 'players'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)  # MLBAM player id
    full_name: Mapped[str] = mapped_column(String(130), nullable=False)
    bats: Mapped[str | None] = mapped_column(String(2))
    throws: Mapped[str | None] = mapped_column(String(2))
    primary_position: Mapped[str | None] = mapped_column(String(12))
    position_type: Mapped[str | None] = mapped_column(String(30))
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RosterSnapshot(Base):
    __tablename__ = 'roster_snapshots'
    __table_args__ = (
        Index('ix_roster_snapshot_latest', 'team_id', 'roster_type', 'fetched_at'),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    team_id: Mapped[int] = mapped_column(ForeignKey('teams.id'), nullable=False)
    roster_type: Mapped[str] = mapped_column(String(30), nullable=False)
    as_of: Mapped[date] = mapped_column(Date, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    source: Mapped[str] = mapped_column(String(100), nullable=False, default='MLB Stats API')
    team: Mapped[Team] = relationship(back_populates='snapshots')
    entries: Mapped[list['RosterEntry']] = relationship(back_populates='snapshot', cascade='all, delete-orphan')


class RosterEntry(Base):
    __tablename__ = 'roster_entries'
    __table_args__ = (
        UniqueConstraint('snapshot_id', 'player_id', name='uq_roster_entry_player'),
        Index('ix_roster_entries_player', 'player_id'),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    snapshot_id: Mapped[int] = mapped_column(ForeignKey('roster_snapshots.id'), nullable=False)
    player_id: Mapped[int] = mapped_column(ForeignKey('players.id'), nullable=False)
    position: Mapped[str | None] = mapped_column(String(15))
    position_type: Mapped[str | None] = mapped_column(String(30))
    jersey_number: Mapped[str | None] = mapped_column(String(8))
    status: Mapped[str | None] = mapped_column(String(80))
    snapshot: Mapped[RosterSnapshot] = relationship(back_populates='entries')
    player: Mapped[Player] = relationship()

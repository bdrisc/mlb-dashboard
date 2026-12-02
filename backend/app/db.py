"""Single SQLAlchemy engine; SQLite is supported for zero-setup local exploration."""
import os
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker


def database_url() -> str:
    return os.getenv('DATABASE_URL', 'sqlite:///./mlb_hub.db')


class Base(DeclarativeBase):
    pass


_engine = None
_SessionFactory = None


def get_engine():
    global _engine
    if _engine is None:
        url = database_url()
        options = {'check_same_thread': False} if url.startswith('sqlite') else {}
        _engine = create_engine(url, pool_pre_ping=True, connect_args=options)
    return _engine


def session_factory():
    global _SessionFactory
    if _SessionFactory is None:
        _SessionFactory = sessionmaker(bind=get_engine(), expire_on_commit=False)
    return _SessionFactory


def get_session():
    with session_factory()() as session:
        yield session

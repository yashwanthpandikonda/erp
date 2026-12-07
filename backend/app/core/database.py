from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from typing import Generator
from backend.app.core.config import settings

# PostgreSQL Engine (SQLite retired per Section 3.1 & Phase A mandates)
engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def init_db_constraints(db_engine):
    """
    Schema constraints and triggers are managed via reference_schema.sql.
    Database integrity is enforced at the PostgreSQL engine level.
    """
    pass


def get_db() -> Generator[Session, None, None]:
    """Dependency for obtaining database sessions."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

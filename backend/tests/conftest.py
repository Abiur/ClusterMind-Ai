"""
Shared pytest fixtures for the ClusterMind AI backend test suite.

Uses a separate on-disk SQLite file for tests (set via DATABASE_URL before
the app is imported) so tests never touch the real dev database, and each
test run starts from a clean, freshly-seeded schema.
"""
import os
import sys
import tempfile

import pytest

# Point at an isolated test DB *before* importing anything from app.* —
# database.py reads DATABASE_URL at import time.
_TEST_DB_FD, _TEST_DB_PATH = tempfile.mkstemp(suffix=".db")
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH}"

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine, SessionLocal  # noqa: E402
from app import models, seed  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="function")
def db_session():
    """Fresh tables + seeded GPU fleet for every test function."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed.seed_if_empty(db)
        yield db
    finally:
        db.close()


@pytest.fixture(scope="function")
def client(db_session):
    """TestClient wired to the same fresh DB as db_session."""
    with TestClient(app) as c:
        yield c

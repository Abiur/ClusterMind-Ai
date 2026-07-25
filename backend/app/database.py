"""
Database configuration for ClusterMind AI.

Uses SQLAlchemy with SQLite. The database file lives in ../database/sqlite.db
relative to the backend root, matching the required project structure.
"""
import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # backend/
PROJECT_ROOT = os.path.dirname(BASE_DIR)  # ClusterMindAI/
DEFAULT_DB_PATH = os.path.join(PROJECT_ROOT, "database", "sqlite.db")

DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

# Make sure the folder that will hold the sqlite file actually exists.
# Previously this was computed from PROJECT_ROOT, which is only correct for
# the local dev folder layout (ClusterMindAI/backend/app/database.py). Inside
# the Docker image the app lives at /app/app/database.py, so that same
# calculation resolved to "/database" (filesystem root) instead of
# "/app/database" -- a directory the process usually can't create, which is
# what produced "unable to open database file". Instead, derive the folder
# straight from whatever DATABASE_URL is actually in effect (env var or
# default), so it works the same locally, in Docker, and on Render.
if DATABASE_URL.startswith("sqlite:///"):
    _db_file_path = DATABASE_URL[len("sqlite:///"):]
    _db_dir = os.path.dirname(_db_file_path) or "."
    os.makedirs(_db_dir, exist_ok=True)

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def run_lightweight_migrations() -> None:
    """SQLite has no proper migration tool wired up in this project, and we
    don't want to wipe the existing demo database every time a model gains a
    field. This adds any missing columns in-place (no-op if already present)
    so `sqlite.db` from an older version keeps working after an upgrade."""
    from sqlalchemy import text

    expected_columns = {
        "jobs": [
            ("priority_reason", "VARCHAR"),
            ("priority_is_auto", "BOOLEAN DEFAULT 0"),
            ("depends_on_job_id", "INTEGER"),
            ("queue_rank", "INTEGER"),
            ("preempted_by_job_id", "INTEGER"),
        ],
        "decision_logs": [
            ("decision_status", "VARCHAR"),
        ],
        "approval_requests": [
            ("choices", "TEXT"),
        ],
    }
    with engine.connect() as conn:
        for table, columns in expected_columns.items():
            existing = {row[1] for row in conn.execute(text(f"PRAGMA table_info({table})"))}
            for col_name, col_type in columns:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}"))
        conn.commit()

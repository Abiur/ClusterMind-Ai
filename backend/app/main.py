"""
ClusterMind AI — FastAPI application entrypoint.

Wires up the database, seeds initial data, launches the background
telemetry simulator, and mounts all route modules.
"""
import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import Base, engine, SessionLocal, run_lightweight_migrations
from . import seed
from .simulator import run_simulator
from .routes import gpus, jobs, scheduler, predictions, optimizations, logs, dashboard, reports, websocket, ml, teams, gpu_requests, chat, demo, approval, analytics

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("clustermind")

Base.metadata.create_all(bind=engine)
run_lightweight_migrations()


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        seed.seed_if_empty(db)
    finally:
        db.close()

    task = asyncio.create_task(run_simulator())
    logger.info("Telemetry simulator started (2s interval).")
    yield
    task.cancel()


app = FastAPI(
    title="ClusterMind AI",
    description="Agentic-AI Powered Decision Engine for Smart GPU Cluster Management.",
    version="4.0.0",
    lifespan=lifespan,
)

# In production, set ALLOWED_ORIGINS to a comma-separated list of your
# Vercel frontend URL(s), e.g. "https://clustermind-ai.vercel.app". Falls
# back to "*" so local development keeps working out of the box.
_origins_env = os.environ.get("ALLOWED_ORIGINS", "*")
allow_origins = [o.strip() for o in _origins_env.split(",")] if _origins_env != "*" else ["*"]

# Browsers reject credentialed (cookie/auth-header) requests made against a
# wildcard "*" origin -- it's not a valid combination per the CORS spec, even
# though CORSMiddleware itself won't complain. This app doesn't use cookies
# (auth is sessionStorage-based on the frontend) so it's safe to only enable
# allow_credentials once a specific origin list is configured.
app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=allow_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dashboard.router)
app.include_router(gpus.router)
app.include_router(jobs.router)
app.include_router(scheduler.router)
app.include_router(predictions.router)
app.include_router(optimizations.router)
app.include_router(logs.router)
app.include_router(reports.router)
app.include_router(websocket.router)
app.include_router(ml.router)
app.include_router(teams.router)
app.include_router(gpu_requests.router)
app.include_router(chat.router)
app.include_router(demo.router)
app.include_router(approval.router)
app.include_router(analytics.router)


@app.get("/")
def root():
    return {"name": "ClusterMind AI API", "status": "online", "docs": "/docs"}

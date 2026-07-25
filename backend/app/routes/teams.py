"""
Teams route — CRUD for teams/projects and their fair-share GPU quota usage.
Powers the Fair-Share Agent (see agents/fairshare_agent.py).
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime, timedelta

from ..database import get_db
from .. import models, schemas
from ..agents import fairshare_agent

router = APIRouter(prefix="/teams", tags=["Teams / Fair-Share"])


@router.get("", response_model=List[schemas.TeamOut])
def list_teams(db: Session = Depends(get_db)):
    return db.query(models.Team).order_by(models.Team.id).all()


@router.post("", response_model=schemas.TeamOut, status_code=201)
def create_team(payload: schemas.TeamCreate, db: Session = Depends(get_db)):
    if db.query(models.Team).filter(models.Team.name == payload.name).first():
        raise HTTPException(status_code=409, detail="A team with this name already exists.")
    team = models.Team(**payload.model_dump())
    db.add(team)
    db.commit()
    db.refresh(team)
    return team


@router.delete("/{team_id}")
def delete_team(team_id: int, db: Session = Depends(get_db)):
    team = db.query(models.Team).filter(models.Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    db.delete(team)
    db.commit()
    return {"status": "deleted", "team_id": team_id}


@router.get("/usage", response_model=List[schemas.TeamUsageOut])
def teams_usage(db: Session = Depends(get_db)):
    """Live quota utilization per team — the numbers behind every Fair-Share
    Agent decision, so the UI can show a quota bar next to the plain-English
    explanation."""
    teams = db.query(models.Team).order_by(models.Team.id).all()
    out = []
    since = datetime.utcnow() - timedelta(hours=24)
    for team in teams:
        team_jobs = db.query(models.Job).filter(models.Job.team_id == team.id).all()
        active_jobs = [j for j in team_jobs if j.status in ("queued", "running")]
        active_equiv = fairshare_agent._team_active_gpu_equiv(team_jobs)
        # BUGFIX: this used to count every job ever flagged borrowed_over_quota
        # for this team, for all time, so the number only ever grew and never
        # reflected "today" as the field name promised. Now it's a real
        # rolling 24h window, submitted_at based.
        borrowed_today = sum(
            1 for j in team_jobs if j.borrowed_over_quota and j.submitted_at and j.submitted_at >= since
        )
        out.append(
            schemas.TeamUsageOut(
                team=schemas.TeamOut.model_validate(team),
                active_gpu_equiv=active_equiv,
                quota_utilization_pct=round(min(999.0, (active_equiv / team.gpu_quota * 100) if team.gpu_quota else 0), 1),
                active_jobs=len(active_jobs),
                borrowed_jobs_today=borrowed_today,
                karma_balance=fairshare_agent._get_karma(team.name),
                karma_max=fairshare_agent.MAX_KARMA,
            )
        )
    return out

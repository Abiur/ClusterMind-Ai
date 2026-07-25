"""
Human Approval Queue
=====================
Any AI decision from the Health Agent, Scheduler Agent, or Optimization
Agent whose Decision Confidence Engine score falls below the AUTO_EXECUTE
threshold (see agents/confidence_engine.py) is automatically filed here as
'pending'. A human reviewer works the queue via GET /approval/pending and
resolves each item with POST /approval/{id}/approve or
POST /approval/{id}/reject.

POST /approval/create is also exposed directly so a request can be filed
manually (e.g. a human operator escalating a borderline call), but in
normal operation the confidence engine files these automatically.
"""
import json
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas

router = APIRouter(prefix="/approval", tags=["Human Approval Queue"])


@router.post("/create", response_model=schemas.ApprovalRequestOut, status_code=201)
def create_approval_request(payload: schemas.ApprovalRequestCreate, db: Session = Depends(get_db)):
    """File a decision into the Human Approval Queue as 'pending'."""
    req = models.ApprovalRequest(
        action=payload.action,
        reason=payload.reason,
        confidence=payload.confidence,
        status="pending",
        agent=payload.agent,
        choices=json.dumps([c.model_dump() for c in payload.choices]) if payload.choices else None,
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


@router.get("/pending", response_model=List[schemas.ApprovalRequestOut])
def list_pending_approvals(agent: Optional[str] = None, db: Session = Depends(get_db)):
    """All decisions currently awaiting human review, most recent first."""
    query = db.query(models.ApprovalRequest).filter(models.ApprovalRequest.status == "pending")
    if agent:
        query = query.filter(models.ApprovalRequest.agent == agent)
    return query.order_by(models.ApprovalRequest.id.desc()).all()


@router.post("/{request_id}/approve", response_model=schemas.ApprovalRequestOut)
def approve_request(request_id: int, payload: schemas.ApprovalRequestReview, db: Session = Depends(get_db)):
    req = db.query(models.ApprovalRequest).filter(models.ApprovalRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail=f"Request already {req.status}.")

    req.status = "approved"
    req.reviewer = payload.reviewer
    req.reviewed_at = datetime.utcnow()

    db.add(
        models.DecisionLog(
            decision_type="approval",
            decision=f"Approved: {req.action}",
            explanation=(
                f"{payload.reviewer} approved a {req.agent or 'agent'} decision "
                f"(confidence {req.confidence:.0f}%): {req.reason}"
            ),
            confidence=100.0,
        )
    )
    db.commit()
    db.refresh(req)
    return req


@router.post("/{request_id}/reject", response_model=schemas.ApprovalRequestOut)
def reject_request(request_id: int, payload: schemas.ApprovalRequestReview, db: Session = Depends(get_db)):
    req = db.query(models.ApprovalRequest).filter(models.ApprovalRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail=f"Request already {req.status}.")

    req.status = "rejected"
    req.reviewer = payload.reviewer
    req.reviewed_at = datetime.utcnow()

    db.add(
        models.DecisionLog(
            decision_type="approval",
            decision=f"Rejected: {req.action}",
            explanation=(
                f"{payload.reviewer} rejected a {req.agent or 'agent'} decision "
                f"(confidence {req.confidence:.0f}%): {req.reason}"
            ),
            confidence=100.0,
        )
    )
    db.commit()
    db.refresh(req)
    return req

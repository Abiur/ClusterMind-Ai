"""
Operator -> Admin GPU add-request approval workflow.

Operators can no longer add a GPU to the cluster directly. Instead they file
a request here; it sits as 'pending' until an admin reviews it from the
Admin Console. If an admin approves it, the GPU is actually created (via the
same builder the admin's direct 'Add GPU' button uses) and linked back to
the request. If no admin has been active recently, the operator is told
up front — "Sorry, no GPU available right now" — instead of silently
queuing forever with no explanation.

Admins can still add GPUs straight away from the Admin Console; that path
(POST /gpus) is untouched and does not go through this queue.
"""
from datetime import datetime, timedelta
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from .gpus import build_gpu_row

router = APIRouter(tags=["GPU Requests"])

# Simple in-memory admin presence tracker for this demo/hackathon build (no
# real auth/session backend exists yet). The Admin Console pings
# /admin/heartbeat periodically while open; if nothing has pinged inside
# ADMIN_ONLINE_WINDOW, we treat the admin as offline.
ADMIN_ONLINE_WINDOW = timedelta(seconds=90)
_last_admin_seen: datetime | None = None


def is_admin_online() -> bool:
    if _last_admin_seen is None:
        return False
    return datetime.utcnow() - _last_admin_seen <= ADMIN_ONLINE_WINDOW


@router.post("/admin/heartbeat")
def admin_heartbeat():
    """Pinged by the Admin Console while it's open, so the platform knows an
    admin is actively around to review GPU requests."""
    global _last_admin_seen
    _last_admin_seen = datetime.utcnow()
    return {"status": "ok", "admin_online": True, "seen_at": _last_admin_seen}


@router.get("/admin/presence")
def admin_presence():
    return {"admin_online": is_admin_online()}


@router.post("/gpu-requests", response_model=schemas.GPURequestSubmitResponse, status_code=201)
def create_gpu_request(payload: schemas.GPURequestCreate, db: Session = Depends(get_db)):
    """Operator files a request to add a new GPU node. Always recorded as
    'pending' so nothing is lost, but the response tells the operator right
    away whether an admin is currently online to review it."""
    online = is_admin_online()

    req = models.GPURequest(
        requested_by=payload.requested_by,
        model_name=payload.model_name,
        cluster=payload.cluster,
        memory_total=payload.memory_total,
        note=payload.note,
        status="pending",
        admin_online_at_request=online,
    )
    db.add(req)
    db.add(
        models.DecisionLog(
            decision_type="cluster",
            decision=f"GPU request submitted by {payload.requested_by}",
            explanation=(
                f"{payload.requested_by} requested a new {payload.model_name} "
                f"({payload.memory_total:.0f}GB) in {payload.cluster}. Awaiting admin approval."
            ),
            confidence=100.0,
        )
    )
    db.commit()
    db.refresh(req)

    message = (
        "Request submitted and waiting for admin approval."
        if online
        else "Sorry, GPU not available right now — no admin is online to approve this request. "
        "It has been queued and will be reviewed as soon as an admin is available."
    )
    return schemas.GPURequestSubmitResponse(request=req, admin_online=online, message=message)


@router.get("/gpu-requests", response_model=List[schemas.GPURequestOut])
def list_gpu_requests(status: str | None = None, requested_by: str | None = None, db: Session = Depends(get_db)):
    q = db.query(models.GPURequest)
    if status:
        q = q.filter(models.GPURequest.status == status)
    if requested_by:
        q = q.filter(models.GPURequest.requested_by == requested_by)
    return q.order_by(models.GPURequest.id.desc()).all()


@router.post("/gpu-requests/{request_id}/approve", response_model=schemas.GPURequestOut)
def approve_gpu_request(request_id: int, payload: schemas.GPURequestReview, db: Session = Depends(get_db)):
    """Admin approves a pending request: this is the ONLY way an
    operator-requested GPU actually gets added to the cluster."""
    req = db.query(models.GPURequest).filter(models.GPURequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="GPU request not found")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail=f"Request already {req.status}.")

    gpu = build_gpu_row(db, None, req.model_name, req.cluster, req.memory_total)
    db.add(
        models.DecisionLog(
            decision_type="cluster",
            decision=f"Approved GPU request from {req.requested_by}",
            explanation=(
                f"Admin {payload.reviewed_by} approved {req.requested_by}'s request and added "
                f"{gpu.name} ({req.memory_total:.0f}GB) to {req.cluster}."
            ),
            confidence=100.0,
        )
    )

    req.status = "approved"
    req.reviewed_by = payload.reviewed_by
    req.review_note = payload.review_note
    req.reviewed_at = datetime.utcnow()
    db.commit()
    db.refresh(gpu)
    req.gpu_id = gpu.id
    db.commit()
    db.refresh(req)
    return req


@router.post("/gpu-requests/{request_id}/reject", response_model=schemas.GPURequestOut)
def reject_gpu_request(request_id: int, payload: schemas.GPURequestReview, db: Session = Depends(get_db)):
    req = db.query(models.GPURequest).filter(models.GPURequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="GPU request not found")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail=f"Request already {req.status}.")

    req.status = "rejected"
    req.reviewed_by = payload.reviewed_by
    req.review_note = payload.review_note
    req.reviewed_at = datetime.utcnow()
    db.add(
        models.DecisionLog(
            decision_type="cluster",
            decision=f"Rejected GPU request from {req.requested_by}",
            explanation=f"Admin {payload.reviewed_by} rejected the request"
            + (f": {payload.review_note}" if payload.review_note else "."),
            confidence=100.0,
        )
    )
    db.commit()
    db.refresh(req)
    return req

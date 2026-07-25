"""
AI-Human Agreement Rate Analytics
===================================
Tracks how often human reviewers agree with (approve) the AI's decisions
that were filed into the Human Approval Queue (see routes/approval.py and
agents/confidence_engine.py).

    agreement_rate = accepted_ai_suggestions / total_reviewed * 100

Every approve/reject call in routes/approval.py already stores the human's
feedback directly on the ApprovalRequest row (status + reviewer +
reviewed_at), so this endpoint simply aggregates that table.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/agreement-rate", response_model=schemas.AgreementRateOut)
def get_agreement_rate(db: Session = Depends(get_db)):
    """AI-Human Agreement Rate across every reviewed item in the Human
    Approval Queue. Items still 'pending' are excluded from the rate
    (they haven't been given human feedback yet) but their count is
    included for context."""
    accepted = (
        db.query(models.ApprovalRequest)
        .filter(models.ApprovalRequest.status == "approved")
        .count()
    )
    rejected = (
        db.query(models.ApprovalRequest)
        .filter(models.ApprovalRequest.status == "rejected")
        .count()
    )
    pending = (
        db.query(models.ApprovalRequest)
        .filter(models.ApprovalRequest.status == "pending")
        .count()
    )
    total_reviewed = accepted + rejected
    rate = round((accepted / total_reviewed) * 100, 1) if total_reviewed > 0 else 0.0

    return schemas.AgreementRateOut(
        agreement_rate=rate,
        accepted=accepted,
        rejected=rejected,
        total_reviewed=total_reviewed,
        pending=pending,
    )


@router.get("/decision-confidence", response_model=schemas.DecisionConfidenceOut)
def get_decision_confidence(db: Session = Depends(get_db)):
    """Decision Confidence Overview — powers the Dashboard card of the same
    name. Aggregates every AI decision that has been scored by the Decision
    Confidence Engine (see agents/confidence_engine.py), which stamps each
    DecisionLog row with a `decision_status` of AUTO_EXECUTE or
    HUMAN_APPROVAL_REQUIRED.

    average_confidence — mean confidence across every scored decision.
    auto_executed_count — decisions the engine let through automatically.
    human_approval_count — decisions the engine flagged for human review.
    pending_approvals — of those, how many are still sitting in the queue
    (i.e. not yet approved/rejected) — same live count the Approval Center
    and Agreement Rate card show, so all three stay in sync.
    """
    scored = (
        db.query(models.DecisionLog)
        .filter(models.DecisionLog.decision_status.isnot(None))
        .all()
    )
    total = len(scored)
    auto_executed = sum(1 for d in scored if d.decision_status == "AUTO_EXECUTE")
    human_approval = sum(1 for d in scored if d.decision_status == "HUMAN_APPROVAL_REQUIRED")
    avg_confidence = round(sum(d.confidence for d in scored) / total, 1) if total else 0.0

    pending = (
        db.query(models.ApprovalRequest)
        .filter(models.ApprovalRequest.status == "pending")
        .count()
    )

    return schemas.DecisionConfidenceOut(
        average_confidence=avg_confidence,
        auto_executed_count=auto_executed,
        human_approval_count=human_approval,
        pending_approvals=pending,
        total_decisions=total,
    )

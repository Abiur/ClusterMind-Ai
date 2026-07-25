from typing import List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..agents import explain_agent

router = APIRouter(tags=["Decision Logs"])


@router.get("/logs", response_model=List[schemas.DecisionLogOut])
def list_logs(
    decision_type: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 200,
    db: Session = Depends(get_db),
):
    query = db.query(models.DecisionLog)
    if decision_type:
        query = query.filter(models.DecisionLog.decision_type == decision_type)
    if q:
        like = f"%{q}%"
        query = query.filter(
            (models.DecisionLog.decision.like(like)) | (models.DecisionLog.explanation.like(like))
        )
    return query.order_by(models.DecisionLog.id.desc()).limit(limit).all()


@router.post("/explain", response_model=schemas.ExplainResult)
def explain(payload: schemas.ExplainRequest, db: Session = Depends(get_db)):
    explanation = explain_agent.explain_custom(payload.decision_type, payload.decision, payload.context)
    log = models.DecisionLog(
        decision_type=payload.decision_type,
        decision=payload.decision,
        explanation=explanation,
        confidence=88.0,
    )
    db.add(log)
    db.commit()
    return schemas.ExplainResult(explanation=explanation, confidence=88.0)

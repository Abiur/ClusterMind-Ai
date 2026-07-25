from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..agents import health_agent, explain_agent, confidence_engine

router = APIRouter(tags=["Predictions"])


@router.get("/predictions", response_model=List[schemas.PredictionOut])
def list_predictions(db: Session = Depends(get_db)):
    return db.query(models.Prediction).order_by(models.Prediction.id.desc()).limit(100).all()


@router.post("/predict", response_model=List[schemas.PredictionOut])
def run_prediction(payload: schemas.PredictRequest, db: Session = Depends(get_db)):
    """Runs the Health Agent for one GPU (or all GPUs) and persists results."""
    query = db.query(models.GPU)
    if payload.gpu_id is not None:
        query = query.filter(models.GPU.id == payload.gpu_id)
    gpus = query.all()

    if not gpus:
        raise HTTPException(status_code=404, detail="No matching GPU(s) found")

    results = []
    for gpu in gpus:
        risk, reason, recommendation = health_agent.assess(gpu)
        explanation = explain_agent.explain_health(gpu.name, risk, reason, recommendation)

        gpu.failure_risk = risk
        gpu.status = health_agent.status_from_risk(risk)
        gpu.health = gpu.status

        pred = models.Prediction(gpu_id=gpu.id, failure_probability=risk, reason=reason)
        db.add(pred)

        # --- Decision Confidence Engine ---
        # Every Health Agent decision gets a 0-100 confidence score. Below
        # the AUTO_EXECUTE threshold it's automatically queued in the Human
        # Approval Queue for review.
        confidence_engine.record_decision(
            db,
            agent="health",
            decision_type="health",
            action=f"{gpu.name}: {risk:.0f}% failure risk",
            reason=explanation,
            confidence=confidence_engine.health_confidence(risk),
            choices=health_agent.alternative_choices(risk, reason, recommendation),
        )
        results.append(pred)

    db.commit()
    for r in results:
        db.refresh(r)
    return results

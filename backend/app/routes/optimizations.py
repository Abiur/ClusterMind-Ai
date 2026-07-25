from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..agents import cost_agent, explain_agent, confidence_engine

router = APIRouter(tags=["Optimization"])


@router.get("/optimizations", response_model=List[schemas.OptimizationOut])
def list_optimizations(db: Session = Depends(get_db)):
    return db.query(models.Optimization).order_by(models.Optimization.id.desc()).limit(100).all()


@router.post("/optimize", response_model=List[schemas.OptimizationOut])
def run_optimize(payload: schemas.OptimizeRequest, db: Session = Depends(get_db)):
    """Runs the Cost Agent for one GPU (or all GPUs) and persists recommendations."""
    query = db.query(models.GPU)
    if payload.gpu_id is not None:
        query = query.filter(models.GPU.id == payload.gpu_id)
    gpus = query.all()

    if not gpus:
        raise HTTPException(status_code=404, detail="No matching GPU(s) found")

    results = []
    for gpu in gpus:
        should_shutdown, saving, recommendation = cost_agent.evaluate(gpu)
        explanation = explain_agent.explain_cost(gpu.name, recommendation, saving)

        opt = models.Optimization(gpu_id=gpu.id, estimated_saving=saving, recommendation=recommendation)
        db.add(opt)

        # --- Decision Confidence Engine ---
        # Every Optimization Agent decision (shutdown recommendation or
        # "no action needed") gets a 0-100 confidence score. Below the
        # AUTO_EXECUTE threshold it's automatically queued in the Human
        # Approval Queue for review.
        confidence = confidence_engine.optimization_confidence(
            usage=gpu.usage,
            idle_hours=cost_agent.idle_hours(gpu),
            is_recommended=should_shutdown,
        )
        action = f"Recommend shutdown: {gpu.name}" if should_shutdown else f"No action: {gpu.name}"
        confidence_engine.record_decision(
            db,
            agent="optimization",
            decision_type="cost",
            action=action,
            reason=explanation,
            confidence=confidence,
            choices=cost_agent.alternative_choices(gpu, should_shutdown, saving, recommendation),
        )
        results.append(opt)

    db.commit()
    for r in results:
        db.refresh(r)
    return results

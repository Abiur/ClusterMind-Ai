"""
Model Evaluation routes.

Exposes honest evaluation metrics (accuracy, ROC-AUC, confusion matrix) for
both ML components — the Scheduler Agent's job-success model and the Health
Agent's failure-risk model — computed on a held-out test split rather than
just asserted in prose. Also exposes a /model/retrain endpoint that re-fits
each model on real accumulated job/telemetry outcomes once enough data
exists, falling back to the synthetic baseline otherwise.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models
from ..ml.success_model import job_success_model
from ..ml.health_model import health_risk_model

router = APIRouter(prefix="/model", tags=["Model Evaluation"])


@router.get("/metrics")
def model_metrics():
    """Held-out test-set accuracy/ROC-AUC/confusion-matrix for both ML
    models, so the ML claim in this project can be checked rather than
    taken on faith."""
    return {
        "job_success_model": job_success_model.metrics,
        "health_risk_model": health_risk_model.metrics,
        "methodology": (
            "Both models are LogisticRegression classifiers trained on a "
            "synthetic dataset (no real historical GPU-cluster failure data "
            "exists for a simulated cluster). Metrics below are computed on "
            "a 20% held-out test split the model never trained on. Call "
            "POST /model/retrain to re-fit on real accumulated job/telemetry "
            "outcomes once the simulator has produced enough finished jobs."
        ),
    }


@router.post("/retrain")
def retrain_models(db: Session = Depends(get_db)):
    """Re-fit both models on real data accumulated during this run, if
    there's enough of it yet (>=50 finished jobs / telemetry ticks).
    Otherwise it re-fits on the synthetic baseline and reports that no live
    retrain happened, rather than silently pretending it did."""

    # --- Job-success model: use every finished job as a labeled example ---
    finished_jobs = (
        db.query(models.Job)
        .filter(models.Job.status.in_(["completed", "failed"]))
        .all()
    )
    job_records = []
    for j in finished_jobs:
        gpu = db.query(models.GPU).filter(models.GPU.id == (j.assigned_gpu or 0)).first()
        if not gpu:
            continue
        mem_free_pct = (
            (gpu.memory_total - gpu.memory_used) / gpu.memory_total * 100 if gpu.memory_total else 0
        )
        label = 1 if j.status == "completed" else 0
        job_records.append((gpu.temperature, gpu.usage, gpu.queue_length, gpu.failure_risk, mem_free_pct, label))

    job_metrics = job_success_model.retrain_from_records(job_records)

    # --- Health-risk model: use telemetry history + whether that GPU later
    # crossed into a critical failure_risk (>=80) as the "failed" label ---
    history = db.query(models.TelemetryHistory).order_by(models.TelemetryHistory.id.desc()).limit(2000).all()
    gpu_current = {g.id: g for g in db.query(models.GPU).all()}
    health_records = []
    for h in history:
        gpu = gpu_current.get(h.gpu_id)
        if not gpu:
            continue
        power_ratio = min(1.0, max(0.0, h.power / 350.0))
        label = 1 if gpu.failure_risk >= 80 else 0
        health_records.append((h.temperature, h.usage, gpu.queue_length, power_ratio, label))

    health_metrics = health_risk_model.retrain_from_records(health_records)

    return {
        "job_success_model": job_metrics,
        "health_risk_model": health_metrics,
        "job_records_used": len(job_records),
        "health_records_used": len(health_records),
    }

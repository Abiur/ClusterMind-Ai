from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas

router = APIRouter(tags=["Dashboard"])


def _compute_stats(db: Session) -> schemas.DashboardStats:
    gpus = db.query(models.GPU).all()
    total = len(gpus)
    healthy = sum(1 for g in gpus if g.status == "healthy")
    warning = sum(1 for g in gpus if g.status == "warning")
    critical = sum(1 for g in gpus if g.status == "critical")
    idle = sum(1 for g in gpus if g.is_idle)
    active_jobs = db.query(models.Job).filter(models.Job.status == "running").count()
    avg_temp = round(sum(g.temperature for g in gpus) / total, 1) if total else 0.0

    since = datetime.utcnow() - timedelta(days=1)
    saved_today = (
        db.query(models.Optimization)
        .filter(models.Optimization.created_at >= since)
        .all()
    )
    money_saved = round(sum(o.estimated_saving for o in saved_today), 2)
    gpus_shutdown_recommended = len({o.gpu_id for o in saved_today if o.estimated_saving > 0})

    # --- Prediction Accuracy: the strongest proof of the ML claim ---
    # For every finished job (completed or failed) that carries an ML
    # predicted-success %, check whether the predicted outcome (>=50% -> was
    # expected to succeed) matches what actually happened.
    finished_jobs = (
        db.query(models.Job)
        .filter(models.Job.status.in_(["completed", "failed"]))
        .all()
    )
    evaluated = [j for j in finished_jobs if j.predicted_success_pct is not None]
    matches = 0
    for j in evaluated:
        predicted_success = j.predicted_success_pct >= 50.0
        actual_success = j.status == "completed"
        if predicted_success == actual_success:
            matches += 1
    accuracy = round((matches / len(evaluated)) * 100, 1) if evaluated else None
    failed_today = sum(
        1
        for j in finished_jobs
        if j.status == "failed" and j.completed_at and j.completed_at >= since
    )

    return schemas.DashboardStats(
        total_gpus=total,
        healthy_gpus=healthy,
        warning_gpus=warning,
        critical_gpus=critical,
        active_jobs=active_jobs,
        idle_gpus=idle,
        money_saved_today=money_saved,
        average_temperature=avg_temp,
        gpus_shutdown_recommended_today=gpus_shutdown_recommended,
        prediction_accuracy_pct=accuracy,
        evaluated_job_count=len(evaluated),
        failed_jobs_today=failed_today,
    )


def build_dashboard_payload(db: Session) -> schemas.DashboardOut:
    """Shared by the REST /dashboard endpoint and the WebSocket broadcaster
    in simulator.py, so both stay perfectly in sync."""
    stats = _compute_stats(db)
    gpus = db.query(models.GPU).order_by(models.GPU.id).all()
    recent_predictions = (
        db.query(models.Prediction).order_by(models.Prediction.id.desc()).limit(8).all()
    )
    recent_decisions = (
        db.query(models.DecisionLog).order_by(models.DecisionLog.id.desc()).limit(8).all()
    )
    return schemas.DashboardOut(
        stats=stats,
        gpus=gpus,
        recent_predictions=recent_predictions,
        recent_decisions=recent_decisions,
    )


@router.get("/dashboard", response_model=schemas.DashboardOut)
def get_dashboard(db: Session = Depends(get_db)):
    return build_dashboard_payload(db)


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    gpu_count = db.query(models.GPU).count()
    return {"status": "ok", "gpus_tracked": gpu_count, "timestamp": datetime.utcnow()}


@router.get("/metrics")
def metrics(db: Session = Depends(get_db)):
    gpus = db.query(models.GPU).all()
    return {
        "gpu_count": len(gpus),
        "avg_temperature": round(sum(g.temperature for g in gpus) / len(gpus), 1) if gpus else 0,
        "avg_usage": round(sum(g.usage for g in gpus) / len(gpus), 1) if gpus else 0,
        "avg_power": round(sum(g.power for g in gpus) / len(gpus), 1) if gpus else 0,
        "total_power_draw": round(sum(g.power for g in gpus), 1),
        "total_queue": sum(g.queue_length for g in gpus),
    }


@router.get("/statistics")
def statistics(db: Session = Depends(get_db)):
    total_jobs = db.query(models.Job).count()
    completed = db.query(models.Job).filter(models.Job.status == "completed").count()
    running = db.query(models.Job).filter(models.Job.status == "running").count()
    total_predictions = db.query(models.Prediction).count()
    total_optimizations = db.query(models.Optimization).count()
    total_savings = round(
        sum(o.estimated_saving for o in db.query(models.Optimization).all()), 2
    )
    total_decisions = db.query(models.DecisionLog).count()
    return {
        "total_jobs": total_jobs,
        "completed_jobs": completed,
        "running_jobs": running,
        "total_predictions": total_predictions,
        "total_optimizations": total_optimizations,
        "total_savings": total_savings,
        "total_decisions": total_decisions,
    }

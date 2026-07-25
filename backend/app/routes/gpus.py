import copy
from datetime import datetime, timedelta
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..agents import health_agent, explain_agent, cost_agent

router = APIRouter(tags=["GPUs"])

WHATIF_SCENARIOS = {
    "overheat": {"temperature": 97.0, "usage": 92.0},
    "overload": {"temperature": 80.0, "usage": 99.0, "queue_length": 12},
    "reset": {"temperature": 55.0, "usage": 25.0, "queue_length": 1},
    # Backdates last_active so the Cost Agent immediately sees this GPU as
    # having been idle long enough to recommend a shutdown — lets a demo
    "idle": {"temperature": 47.0, "usage": 2.0, "queue_length": 0},
}


@router.get("/gpus", response_model=List[schemas.GPUOut])
def list_gpus(cluster: str | None = None, db: Session = Depends(get_db)):
    q = db.query(models.GPU)
    if cluster:
        q = q.filter(models.GPU.cluster == cluster)
    return q.order_by(models.GPU.id).all()


@router.get("/gpus/{gpu_id}", response_model=schemas.GPUOut)
def get_gpu(gpu_id: int, db: Session = Depends(get_db)):
    gpu = db.query(models.GPU).filter(models.GPU.id == gpu_id).first()
    if not gpu:
        raise HTTPException(status_code=404, detail="GPU not found")
    return gpu


def build_gpu_row(db: Session, name: str | None, model_name: str, cluster: str, memory_total: float) -> models.GPU:
    """Shared GPU-row construction used by both the direct admin 'Add GPU'
    endpoint and the operator GPU-request approval flow, so a GPU created
    either way ends up identical."""
    now = datetime.utcnow()
    next_id = (db.query(models.GPU).order_by(models.GPU.id.desc()).first().id + 1) if db.query(models.GPU).count() else 1
    resolved_name = name or f"GPU-{next_id:02d} ({model_name})"

    gpu = models.GPU(
        name=resolved_name,
        cluster=cluster,
        temperature=52.0,
        usage=3.0,
        memory_total=memory_total,
        memory_used=0.0,
        power=60.0,
        status="healthy",
        health="healthy",
        failure_risk=3.0,
        queue_length=0,
        is_idle=True,
        last_active=now,
        created_at=now,
        updated_at=now,
        driver_version="550.90.07",
        firmware_version="96.00.9A.00.02",
        uptime_hours=0.0,
        ecc_errors=0,
        mig_enabled=False,
        mig_total_slices=7,
        mig_used_slices=0,
    )
    db.add(gpu)
    return gpu


@router.post("/gpus", response_model=schemas.GPUOut, status_code=201)
def add_gpu(payload: schemas.GPUCreate, db: Session = Depends(get_db)):
    """Admin-only direct add: instantly scales the cluster out with a new
    node. This path bypasses the operator GPU-request approval queue —
    operators must use POST /gpu-requests instead, which needs admin sign-off."""
    gpu = build_gpu_row(db, payload.name, payload.model_name, payload.cluster, payload.memory_total)
    db.add(
        models.DecisionLog(
            decision_type="cluster",
            decision=f"Added GPU {gpu.name} to {payload.cluster}",
            explanation=f"Admin scaled the cluster out with a new node ({gpu.name}) in {payload.cluster}.",
            confidence=100.0,
        )
    )
    db.commit()
    db.refresh(gpu)
    return gpu


@router.delete("/gpus/{gpu_id}", status_code=200)
def remove_gpu(gpu_id: int, db: Session = Depends(get_db)):
    """Remove (decommission) a GPU node from the cluster (scale-in)."""
    gpu = db.query(models.GPU).filter(models.GPU.id == gpu_id).first()
    if not gpu:
        raise HTTPException(status_code=404, detail="GPU not found")

    active_jobs = db.query(models.Job).filter(models.Job.assigned_gpu == gpu_id, models.Job.status == "running").count()
    if active_jobs > 0:
        raise HTTPException(status_code=409, detail=f"Cannot remove {gpu.name}: {active_jobs} job(s) still running on it.")

    name = gpu.name
    cluster = gpu.cluster
    db.delete(gpu)
    db.add(
        models.DecisionLog(
            decision_type="cluster",
            decision=f"Removed GPU {name} from {cluster}",
            explanation=f"Operator decommissioned {name} from {cluster}.",
            confidence=100.0,
        )
    )
    db.commit()
    return {"status": "removed", "gpu_id": gpu_id}


@router.post("/gpus/{gpu_id}/whatif", response_model=schemas.WhatIfResult)
def whatif(gpu_id: int, payload: schemas.WhatIfRequest, db: Session = Depends(get_db)):
    """Force a GPU into a synthetic scenario (overheat/overload/reset) and show
    the Health Agent reacting live — great for demos."""
    gpu = db.query(models.GPU).filter(models.GPU.id == gpu_id).first()
    if not gpu:
        raise HTTPException(status_code=404, detail="GPU not found")

    scenario = payload.scenario.lower()
    if scenario not in WHATIF_SCENARIOS:
        raise HTTPException(status_code=400, detail=f"Unknown scenario '{payload.scenario}'. Use overheat, overload, reset, or idle.")

    risk_before = gpu.failure_risk
    status_before = gpu.status

    for field, value in WHATIF_SCENARIOS[scenario].items():
        setattr(gpu, field, value)

    if scenario == "idle":
        # Backdate last_active past the Cost Agent's idle threshold AND
        # immediately run + persist the cost evaluation right here — waiting
        # for the next "Run Optimization" click would race the live
        # simulator tick, which could bump usage back up and erase the
        # backdated idle window before the user gets to click it.
        gpu.last_active = datetime.utcnow() - cost_agent.IDLE_DURATION - timedelta(minutes=5)
        gpu.is_idle = True

    risk, reason, recommendation = health_agent.assess(gpu)
    gpu.failure_risk = risk
    gpu.status = health_agent.status_from_risk(risk)
    gpu.health = gpu.status
    gpu.updated_at = datetime.utcnow()

    explanation = explain_agent.explain_whatif(gpu.name, scenario, risk_before, risk, gpu.status)

    db.add(
        models.TelemetryHistory(
            gpu_id=gpu.id,
            temperature=gpu.temperature,
            usage=gpu.usage,
            memory=gpu.memory_used,
            power=gpu.power,
            created_at=datetime.utcnow(),
        )
    )
    db.add(
        models.DecisionLog(
            decision_type="whatif",
            decision=f"What-if '{scenario}' triggered on {gpu.name}",
            explanation=explanation,
            confidence=95.0,
        )
    )

    if scenario == "idle":
        should_shutdown, saving, recommendation = cost_agent.evaluate(gpu)
        opt = models.Optimization(gpu_id=gpu.id, estimated_saving=saving, recommendation=recommendation)
        db.add(opt)
        if should_shutdown:
            db.add(
                models.DecisionLog(
                    decision_type="cost",
                    decision=f"Recommend shutdown: {gpu.name}",
                    explanation=explain_agent.explain_cost(gpu.name, recommendation, saving),
                    confidence=92.0,
                )
            )

    db.commit()
    db.refresh(gpu)

    return schemas.WhatIfResult(
        gpu=gpu,
        triggered=scenario,
        risk_before=risk_before,
        risk_after=risk,
        status_before=status_before,
        status_after=gpu.status,
        agent_reaction=explanation,
    )


@router.post("/gpus/{gpu_id}/predict-failure-demo", response_model=schemas.FailureDemoResult)
def predict_failure_demo(gpu_id: int, payload: schemas.FailureDemoRequest, db: Session = Depends(get_db)):
    """Projects this GPU's telemetry forward step-by-step (rising temperature
    and usage) and runs the real Health Agent (rule engine + trained ML
    model) against each projected point — this is a pure, read-only
    projection, it does NOT mutate the GPU's live state or DB row.

    The point of this is to demonstrate that the Health Agent flags a
    'warning' status *before* the GPU actually becomes 'critical', and to
    quantify exactly how much lead time that early warning bought — the
    core pitch of predictive (vs reactive) GPU health monitoring.
    """
    gpu = db.query(models.GPU).filter(models.GPU.id == gpu_id).first()
    if not gpu:
        raise HTTPException(status_code=404, detail="GPU not found")

    # Work on an in-memory clone so the real GPU/DB row is never touched.
    projected = copy.deepcopy(gpu)

    trace: list[schemas.FailureDemoPoint] = []
    warning_step = None
    critical_step = None
    seconds_per_step = 2.0  # mirrors the live simulator's TICK_SECONDS cadence

    for step in range(payload.steps + 1):
        risk, _, _ = health_agent.assess(projected)
        status = health_agent.status_from_risk(risk)
        trace.append(
            schemas.FailureDemoPoint(
                step=step,
                temperature=round(projected.temperature, 1),
                usage=round(projected.usage, 1),
                risk=risk,
                status=status,
            )
        )
        if status == "warning" and warning_step is None:
            warning_step = step
        if status == "critical" and critical_step is None:
            critical_step = step
            break  # no point projecting further once it's already critical

        projected.temperature = min(100.0, projected.temperature + payload.temp_step)
        projected.usage = min(100.0, projected.usage + payload.usage_step)

    lead_time_seconds = (
        (critical_step - warning_step) * seconds_per_step
        if warning_step is not None and critical_step is not None
        else None
    )

    if warning_step is not None and critical_step is not None:
        narrative = (
            f"The Health Agent raised a 'warning' at step {warning_step} — "
            f"{lead_time_seconds:.0f}s of simulated time before {gpu.name} actually "
            f"reached 'critical' at step {critical_step}. In a real cluster running at "
            f"this cadence, that's your window to migrate jobs off before failure."
        )
    elif warning_step is not None:
        narrative = (
            f"The Health Agent raised a 'warning' at step {warning_step} but the "
            f"projection ended before reaching 'critical' — extend the step count to see "
            f"the full lead time."
        )
    else:
        narrative = f"{gpu.name} stayed within healthy risk thresholds across all {payload.steps} projected steps."

    db.add(
        models.DecisionLog(
            decision_type="health",
            decision=f"Ran predictive failure projection on {gpu.name}",
            explanation=narrative,
            confidence=88.0,
        )
    )
    db.commit()

    return schemas.FailureDemoResult(
        gpu_id=gpu.id,
        gpu_name=gpu.name,
        trace=trace,
        warning_step=warning_step,
        critical_step=critical_step,
        lead_time_seconds=lead_time_seconds,
        seconds_per_step=seconds_per_step,
        narrative=narrative,
    )


@router.post("/gpus/{gpu_id}/mig", response_model=schemas.GPUOut)
def toggle_mig(gpu_id: int, payload: schemas.MigRequest, db: Session = Depends(get_db)):
    """Enable or disable MIG (Multi-Instance GPU) partitioning on a node.
    When enabled, the physical GPU is simulated as `slices` isolated
    instances that the scheduler can hand out to small jobs independently,
    instead of dedicating the whole card to one job at a time."""
    gpu = db.query(models.GPU).filter(models.GPU.id == gpu_id).first()
    if not gpu:
        raise HTTPException(status_code=404, detail="GPU not found")

    active_on_gpu = (
        db.query(models.Job)
        .filter(models.Job.assigned_gpu == gpu_id, models.Job.status.in_(["queued", "running"]))
        .count()
    )
    if active_on_gpu > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot change MIG mode on {gpu.name}: {active_on_gpu} job(s) still active on it.",
        )

    gpu.mig_enabled = payload.enabled
    gpu.mig_total_slices = max(1, payload.slices or 7) if payload.enabled else gpu.mig_total_slices
    gpu.mig_used_slices = 0
    gpu.updated_at = datetime.utcnow()

    db.add(
        models.DecisionLog(
            decision_type="cluster",
            decision=f"{'Enabled' if payload.enabled else 'Disabled'} MIG on {gpu.name}",
            explanation=(
                f"Operator partitioned {gpu.name} into {gpu.mig_total_slices} MIG instances."
                if payload.enabled
                else f"Operator restored {gpu.name} to a single full GPU instance."
            ),
            confidence=100.0,
        )
    )
    db.commit()
    db.refresh(gpu)
    return gpu


@router.get("/clusters", response_model=List[schemas.ClusterOut])
def list_clusters(db: Session = Depends(get_db)):
    gpus = db.query(models.GPU).all()
    by_cluster: dict[str, list[models.GPU]] = {}
    for g in gpus:
        by_cluster.setdefault(g.cluster, []).append(g)

    out = []
    for cluster, items in sorted(by_cluster.items()):
        total = len(items)
        out.append(
            schemas.ClusterOut(
                cluster=cluster,
                total_gpus=total,
                healthy_gpus=sum(1 for g in items if g.status == "healthy"),
                warning_gpus=sum(1 for g in items if g.status == "warning"),
                critical_gpus=sum(1 for g in items if g.status == "critical"),
                average_temperature=round(sum(g.temperature for g in items) / total, 1) if total else 0.0,
                average_usage=round(sum(g.usage for g in items) / total, 1) if total else 0.0,
                total_queue=sum(g.queue_length for g in items),
            )
        )
    return out


@router.get("/history")
def get_history(gpu_id: int | None = None, limit: int = 60, db: Session = Depends(get_db)):
    q = db.query(models.TelemetryHistory)
    if gpu_id is not None:
        q = q.filter(models.TelemetryHistory.gpu_id == gpu_id)
    rows = q.order_by(models.TelemetryHistory.id.desc()).limit(limit).all()
    rows.reverse()
    return [
        {
            "id": r.id,
            "gpu_id": r.gpu_id,
            "temperature": r.temperature,
            "usage": r.usage,
            "memory": r.memory,
            "power": r.power,
            "created_at": r.created_at,
        }
        for r in rows
    ]

from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..agents import scheduler_agent, explain_agent, fairshare_agent, health_agent, cost_agent, confidence_engine
from ..simulator import tick

router = APIRouter(tags=["Jobs"])


def _build_agent_trace(
    fairshare_note: str | None,
    borrowed_over_quota: bool,
    gpu: models.GPU,
    scheduler_reason: str,
    scheduler_confidence: float,
    explanation: str,
) -> list[schemas.AgentTraceStep]:
    """Builds the step-by-step multi-agent reasoning trace shown in the UI —
    every step here calls the SAME agent functions used to actually make the
    scheduling decision, so this is a real trace, not cosmetic filler."""
    trace: list[schemas.AgentTraceStep] = []

    if fairshare_note is not None:
        trace.append(
            schemas.AgentTraceStep(
                agent="fairshare",
                label="Fair-Share Agent",
                status="warn" if borrowed_over_quota else "pass",
                detail=fairshare_note,
                score=None,
            )
        )

    trace.append(
        schemas.AgentTraceStep(
            agent="scheduler",
            label="Scheduler Agent",
            status="pass",
            detail=f"{scheduler_reason} → routed to {gpu.name}.",
            score=round(scheduler_confidence, 1),
        )
    )

    risk, health_reason, health_rec = health_agent.assess(gpu)
    health_status = health_agent.status_from_risk(risk)
    trace.append(
        schemas.AgentTraceStep(
            agent="health",
            label="Health Agent",
            status="pass" if health_status == "healthy" else ("warn" if health_status == "warning" else "fail"),
            detail=f"{health_reason} {health_rec}",
            score=risk,
        )
    )

    hourly_bdt = cost_agent.hourly_cost_bdt(gpu)
    trace.append(
        schemas.AgentTraceStep(
            agent="cost",
            label="Cost Agent",
            status="info",
            detail=(
                f"{gpu.name} rents at ৳{hourly_bdt:,.0f}/hr ({gpu.memory_total:.0f}GB VRAM). "
                f"Cost Agent will flag this for shutdown-saving review once idle."
            ),
            score=hourly_bdt,
        )
    )

    trace.append(
        schemas.AgentTraceStep(
            agent="explain",
            label="Explain Agent",
            status="pass",
            detail=explanation,
            score=scheduler_confidence,
        )
    )

    return trace


def _release_job_resources(db: Session, job: models.Job) -> None:
    """Give back the memory/queue-slot/MIG-slice a job was holding on its
    assigned GPU(s). Shared by natural completion and manual cancellation."""
    gpu_ids = (
        [int(x) for x in job.assigned_gpus.split(",") if x]
        if job.assigned_gpus
        else ([job.assigned_gpu] if job.assigned_gpu else [])
    )
    per_gpu_memory = job.required_memory / max(1, len(gpu_ids))
    for gid in gpu_ids:
        gpu = db.query(models.GPU).filter(models.GPU.id == gid).first()
        if not gpu:
            continue
        gpu.queue_length = max(0, gpu.queue_length - 1)
        gpu.memory_used = max(0.0, gpu.memory_used - per_gpu_memory)
        if job.mig_slices and gpu.mig_enabled:
            gpu.mig_used_slices = max(0, gpu.mig_used_slices - job.mig_slices)


@router.post("/jobs", response_model=schemas.SchedulerResult, status_code=201)
def submit_job(payload: schemas.JobCreate, db: Session = Depends(get_db)):
    """Submits a job and routes it via the Scheduler Agent. The job enters the
    cluster as `queued` and is promoted to `running` (and later `completed`)
    by the background telemetry-tick worker, mirroring a real job scheduler's
    queued -> running -> completed lifecycle instead of an instant jump.

    Supports multi-GPU data-parallel splitting when gpu_count > 1, and MIG
    (Multi-Instance GPU) slice assignment when use_mig=True and gpu_count==1.
    """
    # --- Auto-Priority Agent: resolve "auto" into a concrete priority level ---
    priority_is_auto = payload.priority == "auto"
    priority_reason = None
    if priority_is_auto:
        all_gpus_now = db.query(models.GPU).all()
        cluster_avg_queue = (
            sum(g.queue_length for g in all_gpus_now) / len(all_gpus_now) if all_gpus_now else 0.0
        )
        resolved_priority, priority_reason = scheduler_agent.suggest_auto_priority(
            payload.required_memory, payload.job_type, payload.gpu_count, cluster_avg_queue
        )
        payload.priority = resolved_priority
    else:
        priority_reason = f"Manually set to '{payload.priority}' at submission."

    # --- Fair-Share Agent: quota check before anything else gets scheduled ---
    fairshare_note = None
    borrowed_over_quota = False
    if payload.team_id is not None:
        team = db.query(models.Team).filter(models.Team.id == payload.team_id).first()
        if not team:
            raise HTTPException(status_code=404, detail="Team not found")
        team_jobs = db.query(models.Job).filter(models.Job.team_id == team.id).all()
        all_gpus = db.query(models.GPU).all()
        cluster_free_gpu_equiv = sum(1 for g in all_gpus if g.usage < 20.0 and g.status != "critical")
        decision = fairshare_agent.evaluate(
            team, team_jobs, cluster_free_gpu_equiv, requested_gpu_equiv=float(payload.gpu_count)
        )
        fairshare_note = explain_agent.explain_fairshare(
            team.name, decision.reason, decision.borrowed_over_quota, decision.allowed
        )
        if not decision.allowed:
            db.add(
                models.DecisionLog(
                    decision_type="fairshare",
                    decision=f"Held '{payload.job_name}' for team '{team.name}' — over quota, no idle capacity",
                    explanation=fairshare_note,
                    confidence=95.0,
                )
            )
            db.commit()
            raise HTTPException(status_code=409, detail=fairshare_note)
        borrowed_over_quota = decision.borrowed_over_quota
        db.add(
            models.DecisionLog(
                decision_type="fairshare",
                decision=f"Fair-share check passed for '{payload.job_name}' (team '{team.name}')",
                explanation=fairshare_note,
                confidence=90.0,
            )
        )

    # --- Dependency chains: validate the referenced job exists and isn't itself blocked ---
    if payload.depends_on_job_id is not None:
        dep_job = db.query(models.Job).filter(models.Job.id == payload.depends_on_job_id).first()
        if not dep_job:
            raise HTTPException(status_code=404, detail=f"Dependency job #{payload.depends_on_job_id} not found.")
        if dep_job.status in ("completed", "failed", "cancelled", "preempted") and dep_job.status != "completed":
            raise HTTPException(
                status_code=409,
                detail=f"Dependency job #{dep_job.id} ('{dep_job.job_name}') already ended as '{dep_job.status}' — pick a job that can still complete.",
            )

    # --- MIG partition path: share one physical GPU across several small jobs ---
    if payload.use_mig and payload.gpu_count == 1:
        mig_gpu = scheduler_agent.select_mig_gpu(db, payload.required_memory)
        if mig_gpu is None:
            raise HTTPException(
                status_code=409,
                detail="No MIG-enabled GPU has a free instance slice large enough for this job.",
            )
        eta = scheduler_agent.estimate_completion_time(mig_gpu, payload.required_memory, payload.priority)
        ml_success_pct = round(scheduler_agent.ml_success_probability(mig_gpu), 1)
        reason = (
            f"Assigned to a MIG instance on {mig_gpu.name} "
            f"(slice {mig_gpu.mig_used_slices + 1}/{mig_gpu.mig_total_slices}). "
            f"ML predicted success {ml_success_pct:.0f}%."
        )
        explanation = explain_agent.explain_scheduler(mig_gpu.name, reason, 92.0)

        job = models.Job(
            job_name=payload.job_name,
            required_memory=payload.required_memory,
            priority=payload.priority,
            status="queued",
            assigned_gpu=mig_gpu.id,
            assigned_gpus=str(mig_gpu.id),
            job_type="mig-slice",
            estimated_time=eta,
            mig_slices=1,
            predicted_success_pct=ml_success_pct,
            team_id=payload.team_id,
            borrowed_over_quota=borrowed_over_quota,
            priority_reason=priority_reason,
            priority_is_auto=priority_is_auto,
            depends_on_job_id=payload.depends_on_job_id,
        )
        db.add(job)
        mig_gpu.mig_used_slices += 1
        mig_gpu.queue_length = min(12, mig_gpu.queue_length + 1)
        mig_gpu.memory_used = min(mig_gpu.memory_total, mig_gpu.memory_used + payload.required_memory)

        # --- Decision Confidence Engine ---
        confidence_engine.record_decision(
            db,
            agent="scheduler",
            decision_type="scheduler",
            action=f"Assigned '{payload.job_name}' to a MIG slice on {mig_gpu.name}",
            reason=explanation,
            confidence=confidence_engine.scheduler_confidence(92.0),
        )
        db.commit()
        db.refresh(job)

        return schemas.SchedulerResult(
            recommended_gpu=mig_gpu.id,
            gpu_name=mig_gpu.name,
            split_gpu_ids=[mig_gpu.id],
            split_gpu_names=[mig_gpu.name],
            job_type="mig-slice",
            reason=reason,
            confidence=92.0,
            estimated_time=eta,
            explanation=explanation,
            job_id=job.id,
            candidates_debug=[],
            why_not_others=[],
            cross_cluster_used=False,
            ml_confidence_pct=ml_success_pct,
            fairshare_note=fairshare_note,
            agent_trace=_build_agent_trace(fairshare_note, borrowed_over_quota, mig_gpu, reason, 92.0, explanation),
        )

    best, reason, confidence, candidates_debug, why_not_others, cross_cluster_used, split_gpus, job_type = (
        scheduler_agent.select_best_gpu(
            db, payload.required_memory, payload.priority, payload.gpu_count,
            job_type=payload.job_type, cluster=payload.cluster,
        )
    )

    preempted_jobs: list[schemas.PreemptedJobInfo] = []

    # --- Preemption Agent: no room, but this is a high/critical job — see if
    # we can evict a lower-priority running job to make space. Only tried
    # for single-GPU (non-split) jobs, which covers the overwhelming
    # majority of submissions and keeps the eviction blast radius small.
    if best is None and payload.gpu_count == 1:
        victim = scheduler_agent.find_preemption_candidate(
            db, payload.required_memory, payload.priority, cluster=payload.cluster
        )
        if victim is not None:
            victim_job, victim_gpu = victim
            preempted_jobs.append(
                schemas.PreemptedJobInfo(
                    job_id=victim_job.id,
                    job_name=victim_job.job_name,
                    previous_priority=victim_job.priority,
                    gpu_id=victim_gpu.id,
                    gpu_name=victim_gpu.name,
                )
            )
            note = (
                f"Preempted by higher-priority job '{payload.job_name}' ({payload.priority}) — "
                f"evicted while running on {victim_gpu.name} to free capacity."
            )
            _release_job_resources(db, victim_job)
            victim_job.status = "preempted"
            victim_job.completed_at = datetime.utcnow()
            victim_job.failure_note = note
            db.add(
                models.DecisionLog(
                    decision_type="scheduler",
                    decision=f"Preempted '{victim_job.job_name}' ({victim_job.priority}) for '{payload.job_name}' ({payload.priority})",
                    explanation=note,
                    confidence=88.0,
                )
            )
            db.flush()  # make the freed memory visible to a fresh eligibility check

            best, reason, confidence, candidates_debug, why_not_others, cross_cluster_used, split_gpus, job_type = (
                scheduler_agent.select_best_gpu(
                    db, payload.required_memory, payload.priority, payload.gpu_count,
                    job_type=payload.job_type, cluster=payload.cluster,
                )
            )

    if best is None:
        db.rollback()
        raise HTTPException(status_code=409, detail=reason)

    eta = scheduler_agent.estimate_completion_time(best, payload.required_memory, payload.priority)
    explanation = explain_agent.explain_scheduler(best.name, reason, confidence)

    ml_confidence_pct = candidates_debug[0]["ml_success_pct"] if candidates_debug else None

    per_gpu_memory = payload.required_memory / max(1, payload.gpu_count)

    job = models.Job(
        job_name=payload.job_name,
        required_memory=payload.required_memory,
        priority=payload.priority,
        status="queued",
        assigned_gpu=best.id,
        assigned_gpus=",".join(str(g.id) for g in split_gpus),
        job_type=job_type,
        estimated_time=eta,
        predicted_success_pct=ml_confidence_pct if ml_confidence_pct is not None else 90.0,
        team_id=payload.team_id,
        borrowed_over_quota=borrowed_over_quota,
        priority_reason=priority_reason,
        priority_is_auto=priority_is_auto,
        depends_on_job_id=payload.depends_on_job_id,
    )
    db.add(job)

    for g in split_gpus:
        g.queue_length = min(12, g.queue_length + 1)
        g.memory_used = min(g.memory_total, g.memory_used + per_gpu_memory)

    split_note = (
        f" Split across {len(split_gpus)} GPUs (data-parallel): "
        + ", ".join(g.name for g in split_gpus) + "."
        if len(split_gpus) > 1 else ""
    )
    preemption_note = (
        f" Made room by preempting '{preempted_jobs[0].job_name}' (was {preempted_jobs[0].previous_priority})."
        if preempted_jobs
        else ""
    )

    # --- Decision Confidence Engine ---
    # Every Scheduler Agent decision gets a 0-100 confidence score
    # (derived from the gap between the winning GPU and the runner-up).
    # Below the AUTO_EXECUTE threshold it's automatically queued in the
    # Human Approval Queue for review.
    confidence_engine.record_decision(
        db,
        agent="scheduler",
        decision_type="scheduler",
        action=f"Assigned '{payload.job_name}' to {best.name}",
        reason=explanation + split_note + preemption_note,
        confidence=confidence_engine.scheduler_confidence(confidence),
        choices=scheduler_agent.candidate_choices(best.name, reason, why_not_others),
    )
    db.commit()
    db.refresh(job)

    if preempted_jobs:
        for pj in preempted_jobs:
            db.query(models.Job).filter(models.Job.id == pj.job_id).update({"preempted_by_job_id": job.id})
        db.commit()

    return schemas.SchedulerResult(
        recommended_gpu=best.id,
        gpu_name=best.name,
        split_gpu_ids=[g.id for g in split_gpus],
        split_gpu_names=[g.name for g in split_gpus],
        job_type=job_type,
        reason=reason,
        confidence=confidence,
        estimated_time=eta,
        explanation=explanation + split_note + preemption_note,
        job_id=job.id,
        candidates_debug=candidates_debug,
        why_not_others=why_not_others,
        cross_cluster_used=cross_cluster_used,
        ml_confidence_pct=ml_confidence_pct,
        fairshare_note=fairshare_note,
        agent_trace=_build_agent_trace(fairshare_note, borrowed_over_quota, best, reason, confidence, explanation + split_note + preemption_note),
        preempted_jobs=preempted_jobs,
    )


@router.get("/jobs", response_model=List[schemas.JobOut])
def list_jobs(db: Session = Depends(get_db)):
    return db.query(models.Job).order_by(models.Job.id.desc()).all()


@router.patch("/jobs/reorder")
def reorder_jobs(payload: schemas.JobReorderRequest, db: Session = Depends(get_db)):
    """Drag-and-drop reorder for the queued-jobs list. Only affects jobs that
    are still `queued` — a lower rank (closer to the top) is promoted to
    `running` sooner by the simulator's staggered wait, which is what makes
    dragging a job to the top of the list visibly move up its own countdown."""
    ids = [e.job_id for e in payload.order]
    jobs = db.query(models.Job).filter(models.Job.id.in_(ids)).all()
    by_id = {j.id: j for j in jobs}
    updated = 0
    skipped = []
    for entry in payload.order:
        job = by_id.get(entry.job_id)
        if not job:
            skipped.append(entry.job_id)
            continue
        if job.status != "queued":
            skipped.append(entry.job_id)
            continue
        job.queue_rank = entry.rank
        updated += 1
    db.commit()
    return {"updated": updated, "skipped_not_queued_or_missing": skipped}


@router.patch("/jobs/{job_id}/priority", response_model=schemas.JobOut)
def update_job_priority(job_id: int, payload: schemas.JobPriorityUpdate, db: Session = Depends(get_db)):
    """Lets an operator override a job's priority after submission — either
    to a fixed custom level, or back to 'auto' to let the Auto-Priority
    Agent re-evaluate it. Only queued/running jobs can be changed. For a
    still-queued job, the ETA is recomputed against the new priority so the
    countdown shown in the UI stays honest."""
    job = db.query(models.Job).filter(models.Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status not in ("queued", "running"):
        raise HTTPException(status_code=409, detail=f"Job is already {job.status}; priority can no longer be changed.")

    old_priority = job.priority
    requested = payload.priority.lower().strip()

    if requested == "auto":
        all_gpus_now = db.query(models.GPU).all()
        cluster_avg_queue = (
            sum(g.queue_length for g in all_gpus_now) / len(all_gpus_now) if all_gpus_now else 0.0
        )
        new_priority, reason = scheduler_agent.suggest_auto_priority(
            job.required_memory, job.job_type, len(job.assigned_gpus.split(",")) if job.assigned_gpus else 1,
            cluster_avg_queue,
        )
        job.priority = new_priority
        job.priority_is_auto = True
        job.priority_reason = reason
    else:
        if requested not in scheduler_agent.PRIORITY_LEVELS:
            raise HTTPException(status_code=422, detail=f"Priority must be one of {scheduler_agent.PRIORITY_LEVELS} or 'auto'.")
        job.priority = requested
        job.priority_is_auto = False
        who = f" by {payload.changed_by}" if payload.changed_by else ""
        job.priority_reason = f"Manually overridden to '{requested}'{who}."

    # Keep the countdown honest: re-estimate ETA for still-queued jobs so a
    # bump to 'critical' visibly shortens the wait shown in the UI.
    if job.status == "queued" and job.assigned_gpu:
        gpu = db.query(models.GPU).filter(models.GPU.id == job.assigned_gpu).first()
        if gpu:
            job.estimated_time = scheduler_agent.estimate_completion_time(gpu, job.required_memory, job.priority)

    db.add(
        models.DecisionLog(
            decision_type="scheduler",
            decision=f"Priority for '{job.job_name}' changed {old_priority} -> {job.priority}",
            explanation=job.priority_reason or "",
            confidence=100.0 if not job.priority_is_auto else 85.0,
        )
    )
    db.commit()
    db.refresh(job)
    return job


@router.delete("/jobs/{job_id}")
def cancel_job(job_id: int, db: Session = Depends(get_db)):
    """Cancel/kill a queued or running job, immediately freeing whatever
    memory, queue slot, or MIG slice it was holding on its GPU(s)."""
    job = db.query(models.Job).filter(models.Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status in ("completed", "cancelled", "failed"):
        raise HTTPException(status_code=409, detail=f"Job is already {job.status}; cannot cancel.")

    _release_job_resources(db, job)
    previous_status = job.status
    job.status = "cancelled"
    job.completed_at = datetime.utcnow()

    db.add(
        models.DecisionLog(
            decision_type="scheduler",
            decision=f"Cancelled job '{job.job_name}'",
            explanation=f"Operator killed job '{job.job_name}' while it was {previous_status}; its GPU resources were released immediately.",
            confidence=100.0,
        )
    )
    db.commit()
    return {"status": "cancelled", "job_id": job_id}


@router.post("/simulate")
def simulate(payload: schemas.SimulateRequest, db: Session = Depends(get_db)):
    """Manually advances the telemetry simulator by N ticks (useful for demos)."""
    for _ in range(max(1, min(payload.ticks, 50))):
        tick(db)
    return {"status": "ok", "ticks_run": payload.ticks}

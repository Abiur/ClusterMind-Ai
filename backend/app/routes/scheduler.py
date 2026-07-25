from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..agents import scheduler_agent, explain_agent, confidence_engine

router = APIRouter(tags=["Scheduler"])


def _build_result(db, best, reason, confidence, candidates_debug, why_not_others, cross_cluster_used, split_gpus, job_type, payload, job_id=None, effective_priority=None):
    priority_for_eta = effective_priority or payload.priority
    if best is None:
        return schemas.SchedulerResult(
            recommended_gpu=None,
            gpu_name=None,
            job_type=job_type,
            reason=reason,
            confidence=0.0,
            estimated_time=0.0,
            explanation=reason,
            candidates_debug=candidates_debug,
            why_not_others=why_not_others,
            cross_cluster_used=cross_cluster_used,
        )

    eta = scheduler_agent.estimate_completion_time(best, payload.required_memory, priority_for_eta)
    explanation = explain_agent.explain_scheduler(best.name, reason, confidence)
    ml_confidence_pct = candidates_debug[0]["ml_success_pct"] if candidates_debug else None

    return schemas.SchedulerResult(
        recommended_gpu=best.id,
        gpu_name=best.name,
        split_gpu_ids=[g.id for g in split_gpus],
        split_gpu_names=[g.name for g in split_gpus],
        job_type=job_type,
        reason=reason,
        confidence=confidence,
        estimated_time=eta,
        explanation=explanation,
        job_id=job_id,
        candidates_debug=candidates_debug,
        why_not_others=why_not_others,
        cross_cluster_used=cross_cluster_used,
        ml_confidence_pct=ml_confidence_pct,
    )


@router.post("/scheduler", response_model=schemas.SchedulerResult)
def run_scheduler(payload: schemas.SchedulerRequest, db: Session = Depends(get_db)):
    """Dry-run recommendation only — does not assign or mutate any GPU state.
    If no GPU currently fits but this is a high/critical job that *could*
    preempt a lower-priority running job, that's surfaced here too so the
    operator can see the tradeoff before actually submitting."""
    effective_priority = payload.priority
    auto_priority_reason = None
    if payload.priority == "auto":
        all_gpus_now = db.query(models.GPU).all()
        cluster_avg_queue = (
            sum(g.queue_length for g in all_gpus_now) / len(all_gpus_now) if all_gpus_now else 0.0
        )
        effective_priority, auto_priority_reason = scheduler_agent.suggest_auto_priority(
            payload.required_memory, payload.job_type, payload.gpu_count, cluster_avg_queue
        )

    best, reason, confidence, candidates_debug, why_not_others, cross_cluster_used, split_gpus, job_type = (
        scheduler_agent.select_best_gpu(
            db, payload.required_memory, effective_priority, payload.gpu_count,
            job_type=payload.job_type, cluster=payload.cluster,
        )
    )

    preempted_jobs: list[schemas.PreemptedJobInfo] = []
    if best is None and payload.gpu_count == 1:
        victim = scheduler_agent.find_preemption_candidate(
            db, payload.required_memory, effective_priority, cluster=payload.cluster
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
            reason = (
                f"No GPU currently free, but submitting will preempt '{victim_job.job_name}' "
                f"({victim_job.priority}) running on {victim_gpu.name} to make room."
            )

    result = _build_result(db, best, reason, confidence, candidates_debug, why_not_others, cross_cluster_used, split_gpus, job_type, payload, effective_priority=effective_priority)
    result.preempted_jobs = preempted_jobs
    if auto_priority_reason:
        result.fairshare_note = (result.fairshare_note + " " if result.fairshare_note else "") + f"[Auto-priority] {auto_priority_reason}"

    if best is not None:
        # --- Decision Confidence Engine (dry-run: no GPU state is mutated,
        # only the audit trail / approval queue, matching this endpoint's
        # existing "recommendation only" contract) ---
        confidence_engine.record_decision(
            db,
            agent="scheduler",
            decision_type="scheduler",
            action=f"Recommended {best.name} for '{payload.job_name}'",
            reason=result.explanation,
            confidence=confidence_engine.scheduler_confidence(confidence),
            choices=scheduler_agent.candidate_choices(best.name, reason, why_not_others),
        )
        db.commit()

    return result


@router.get("/scheduler/weights", response_model=schemas.WeightsOut)
def get_scheduler_weights():
    return schemas.WeightsOut(**scheduler_agent.get_weights())


@router.post("/scheduler/weights", response_model=schemas.WeightsOut)
def update_scheduler_weights(payload: schemas.WeightsIn):
    updated = scheduler_agent.set_weights(payload.model_dump(exclude_none=True))
    return schemas.WeightsOut(**updated)

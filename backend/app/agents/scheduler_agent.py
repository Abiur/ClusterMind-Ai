"""
Scheduler Agent — selects the best GPU(s) for a submitted job.

Hybrid ranking = weighted rule-based composite score + ML job-success
prediction. Supports:
  - user-adjustable factor weights (temperature/usage/memory/queue/risk)
  - job-type aware weighting (memory-heavy vs latency-critical vs balanced)
  - multi-GPU job splitting (gpu_count > 1 -> data-parallel simulation)
  - cross-cluster fallback when the requested cluster has no eligible GPU
  - "why not the others" explanations for every rejected candidate
"""
from typing import Optional, Tuple, List, Dict
from sqlalchemy.orm import Session
from .. import models
from ..ml.success_model import job_success_model

DEFAULT_WEIGHTS: Dict[str, float] = {
    "temperature": 1.0,
    "usage": 1.0,
    "memory": 1.0,
    "queue": 5.0,   # matches the original implicit weighting (queue_length * 5)
    "risk": 1.0,
}

# Global, in-memory, admin-adjustable weights (reset on process restart).
# Exposed via GET/POST /scheduler/weights so the Settings page sliders can
# tune scheduling behaviour live, across every request.
_current_weights: Dict[str, float] = dict(DEFAULT_WEIGHTS)

JOB_TYPES = ("balanced", "memory-heavy", "latency-critical")


def get_weights() -> Dict[str, float]:
    return dict(_current_weights)


def set_weights(weights: Dict[str, float]) -> Dict[str, float]:
    for k in DEFAULT_WEIGHTS:
        if k in weights and weights[k] is not None:
            _current_weights[k] = max(0.0, float(weights[k]))
    return get_weights()


PRIORITY_LEVELS = ("low", "normal", "high", "critical")
PRIORITY_RANK = {"low": 0, "normal": 1, "high": 2, "critical": 3}


def find_preemption_candidate(
    db: Session,
    required_memory: float,
    priority: str,
    cluster: Optional[str] = None,
):
    """Preemption Agent: when no GPU has enough free capacity for a
    high/critical job, look for a currently *running* job with a strictly
    lower priority whose GPU would have enough room once that job is
    evicted. Only high/critical jobs may preempt, and only lower-priority
    victims are eligible — a critical job can bump a normal one, never the
    other way around. Prefers the lowest-priority, most-recently-started
    victim (minimizes wasted compute on work that was closest to finishing).
    Returns (victim_job, victim_gpu), or None if no safe preemption exists.
    """
    if PRIORITY_RANK.get(priority, 1) < PRIORITY_RANK["high"]:
        return None

    running_jobs = db.query(models.Job).filter(models.Job.status == "running").all()

    candidates = []
    for job in running_jobs:
        if PRIORITY_RANK.get(job.priority, 1) >= PRIORITY_RANK.get(priority, 1):
            continue  # only strictly-lower-priority victims
        if not job.assigned_gpu:
            continue
        gpu = db.query(models.GPU).filter(models.GPU.id == job.assigned_gpu).first()
        if not gpu:
            continue
        if cluster and gpu.cluster != cluster:
            continue
        if gpu.status == "critical":
            continue
        free_after_evict = (gpu.memory_total - gpu.memory_used) + job.required_memory
        if free_after_evict >= required_memory:
            candidates.append((job, gpu))

    if not candidates:
        return None

    candidates.sort(
        key=lambda pair: (
            PRIORITY_RANK.get(pair[0].priority, 1),
            -(pair[0].started_at or pair[0].submitted_at).timestamp(),
        )
    )
    return candidates[0]


def suggest_auto_priority(required_memory, job_type, gpu_count, cluster_avg_queue=0.0):
    """Auto-Priority Agent: when the operator doesn't pin a priority, infer a
    sensible one from the job's own shape instead of defaulting everyone to
    'normal'. Small/latency-sensitive jobs get bumped up (they're cheap to
    run now and keep the queue moving); huge multi-GPU jobs get a gentler
    default since they'll dominate a GPU for a while anyway. Returns
    (priority, human-readable reason) so the UI/decision log can explain it.
    """
    if job_type == "latency-critical":
        return "high", "Auto-priority: latency-critical job type -> boosted to High."
    if gpu_count >= 4 or required_memory >= 48:
        return "normal", "Auto-priority: large multi-GPU/memory footprint -> kept at Normal to avoid starving small jobs."
    if required_memory <= 6 and gpu_count == 1:
        if cluster_avg_queue >= 3:
            return "high", "Auto-priority: small quick job + busy queue -> boosted to High to keep the queue moving."
        return "normal", "Auto-priority: small job on a quiet cluster -> Normal is sufficient."
    if job_type == "memory-heavy":
        return "normal", "Auto-priority: memory-heavy batch job -> Normal (not latency-sensitive)."
    return "normal", "Auto-priority: no strong signal either way -> defaulted to Normal."


def infer_job_type(required_memory: float, priority: str, job_type: Optional[str] = None) -> str:
    if job_type in JOB_TYPES:
        return job_type
    if required_memory >= 32:
        return "memory-heavy"
    if priority in ("high", "critical"):
        return "latency-critical"
    return "balanced"


def _effective_weights(job_type: str, base: Optional[Dict[str, float]] = None) -> Dict[str, float]:
    w = dict(base or _current_weights)
    if job_type == "memory-heavy":
        w["memory"] = w.get("memory", 1.0) * 1.7
    elif job_type == "latency-critical":
        w["queue"] = w.get("queue", 5.0) * 1.6
    return w


def score_gpu(gpu: models.GPU, weights: Optional[Dict[str, float]] = None) -> float:
    w = weights or DEFAULT_WEIGHTS
    memory_usage_pct = (gpu.memory_used / gpu.memory_total * 100) if gpu.memory_total else 0
    return (
        gpu.temperature * w.get("temperature", 1.0)
        + gpu.usage * w.get("usage", 1.0)
        + memory_usage_pct * w.get("memory", 1.0)
        + (gpu.queue_length * w.get("queue", 5.0))
        + gpu.failure_risk * w.get("risk", 1.0)
    )


def ml_success_probability(gpu: models.GPU) -> float:
    """Public entry point for the ML job-success model — used both for hybrid
    ranking and for stamping a job's predicted success % at submission time
    (including MIG-slice jobs, which skip the full ranking path)."""
    return _ml_success(gpu)


def _ml_success(gpu: models.GPU) -> float:
    mem_free_pct = (
        (gpu.memory_total - gpu.memory_used) / gpu.memory_total * 100 if gpu.memory_total else 0
    )
    return round(
        job_success_model.predict_success(
            gpu.temperature, gpu.usage, gpu.queue_length, gpu.failure_risk, mem_free_pct
        ),
        1,
    )


def _hybrid_rank(eligible: List[models.GPU], weights: Dict[str, float]) -> List[dict]:
    """Blend rule-based composite score with ML success probability.
    Lower final_score is better (consistent with the original rule score)."""
    rows = []
    for g in eligible:
        rule_score = score_gpu(g, weights)
        ml_success = _ml_success(g)
        # Higher ML success pulls the score down (more favourable).
        final_score = rule_score - (ml_success / 100.0) * 20.0
        rows.append(
            {
                "gpu": g,
                "gpu_id": g.id,
                "name": g.name,
                "rule_score": round(rule_score, 2),
                "ml_success_pct": ml_success,
                "final_score": round(final_score, 2),
            }
        )
    rows.sort(key=lambda r: r["final_score"])
    return rows


def _why_not(winner_row: dict, other_row: dict) -> str:
    """Pick the dominant reason a candidate lost out to the winner."""
    w, o = winner_row["gpu"], other_row["gpu"]
    deltas = {
        "higher temperature": o.temperature - w.temperature,
        "higher usage": o.usage - w.usage,
        "longer queue": (o.queue_length - w.queue_length) * 5,
        "higher failure risk": o.failure_risk - w.failure_risk,
        "lower predicted success": winner_row["ml_success_pct"] - other_row["ml_success_pct"],
    }
    factor, value = max(deltas.items(), key=lambda kv: kv[1])
    if value <= 0:
        return f"{o.name} was close, but ranked lower overall (final score {other_row['final_score']:.1f} vs {winner_row['final_score']:.1f})."
    return f"{o.name} was passed over due to {factor} (final score {other_row['final_score']:.1f} vs {winner_row['final_score']:.1f})."


def select_best_gpu(
    db: Session,
    required_memory: float,
    priority: str,
    gpu_count: int = 1,
    job_type: Optional[str] = None,
    weights: Optional[Dict[str, float]] = None,
    cluster: Optional[str] = None,
) -> Tuple[Optional[models.GPU], str, float, List[dict], List[dict], bool, List[models.GPU], str]:
    """
    Returns:
      best_gpu, reason, confidence, candidates_debug, why_not_others,
      cross_cluster_used, split_gpus (for gpu_count > 1, includes best_gpu),
      effective_job_type
    """
    effective_job_type = infer_job_type(required_memory, priority, job_type)
    eff_weights = _effective_weights(effective_job_type, weights)

    per_gpu_memory = required_memory / max(1, gpu_count)

    def _eligible_in(query):
        candidates = query.filter(models.GPU.status != "critical").all()
        return [g for g in candidates if (g.memory_total - g.memory_used) >= per_gpu_memory]

    cross_cluster_used = False
    base_query = db.query(models.GPU)
    if cluster:
        eligible = _eligible_in(base_query.filter(models.GPU.cluster == cluster))
        if len(eligible) < gpu_count:
            # Cross-cluster load balancing fallback.
            eligible = _eligible_in(db.query(models.GPU))
            cross_cluster_used = True
    else:
        eligible = _eligible_in(base_query)

    if not eligible or len(eligible) < gpu_count:
        return None, "No healthy GPU currently has enough free memory for this job.", 0.0, [], [], cross_cluster_used, [], effective_job_type

    ranked = _hybrid_rank(eligible, eff_weights)
    winner_row = ranked[0]
    best = winner_row["gpu"]

    split_gpus = [row["gpu"] for row in ranked[:gpu_count]] if gpu_count > 1 else [best]

    if len(ranked) > 1:
        gap = max(ranked[1]["final_score"] - winner_row["final_score"], 0)
        confidence = min(70 + gap, 99)
    else:
        confidence = 90.0

    free_memory = best.memory_total - best.memory_used
    cluster_note = f" (cross-cluster fallback used)" if cross_cluster_used else ""
    reason = (
        f"Selected {best.name}: lowest hybrid score ({winner_row['final_score']:.1f}, "
        f"ML predicted success {winner_row['ml_success_pct']:.0f}%) among {len(eligible)} eligible "
        f"GPU(s) for a '{effective_job_type}' job — temp {best.temperature:.0f}°C, "
        f"usage {best.usage:.0f}%, free memory {free_memory:.0f}GB, queue {best.queue_length}, "
        f"failure risk {best.failure_risk:.0f}%.{cluster_note}"
    )

    candidates_debug = [
        {
            "gpu_id": r["gpu_id"],
            "name": r["name"],
            "rule_score": r["rule_score"],
            "ml_success_pct": r["ml_success_pct"],
            "final_score": r["final_score"],
        }
        for r in ranked
    ]

    why_not_others = [
        {"gpu_id": r["gpu_id"], "name": r["name"], "explanation": _why_not(winner_row, r)}
        for r in ranked[gpu_count:]
    ]

    return best, reason, round(confidence, 1), candidates_debug, why_not_others, cross_cluster_used, split_gpus, effective_job_type


def candidate_choices(best_name: str, reason: str, why_not_others: List[dict]) -> List[dict]:
    """Build the Human Approval Queue's "Alternatives Considered" list for a
    Scheduler Agent decision, straight from the same `why_not_others` debug
    data already computed by select_best_gpu() — the winning GPU plus every
    rejected candidate and the reason it lost out."""
    choices = [{"label": best_name, "detail": f"Selected — {reason}", "selected": True}]
    choices += [
        {"label": c["name"], "detail": c["explanation"], "selected": False}
        for c in why_not_others
    ]
    return choices


def estimate_completion_time(gpu: models.GPU, required_memory: float, priority: str) -> float:
    """Rough ETA in minutes based on load, queue and priority."""
    base = 5 + (required_memory * 0.8)
    queue_penalty = gpu.queue_length * 3
    load_penalty = (gpu.usage / 100) * 10
    priority_factor = {"low": 1.3, "normal": 1.0, "high": 0.8, "critical": 0.6}.get(priority, 1.0)
    return round((base + queue_penalty + load_penalty) * priority_factor, 1)


def select_mig_gpu(db: Session, required_memory: float) -> Optional[models.GPU]:
    """Pick the best MIG-enabled GPU with a free instance slice large enough
    for this job. Simulates NVIDIA Multi-Instance GPU partitioning: a single
    physical GPU is sliced into up to `mig_total_slices` isolated instances,
    each with an even share of memory, so several small jobs can run on one
    card simultaneously instead of queuing behind each other."""
    candidates = (
        db.query(models.GPU)
        .filter(models.GPU.mig_enabled.is_(True), models.GPU.status != "critical")
        .all()
    )
    eligible = []
    for g in candidates:
        if g.mig_used_slices >= g.mig_total_slices:
            continue
        per_slice_memory = g.memory_total / max(1, g.mig_total_slices)
        if per_slice_memory >= required_memory and (g.memory_total - g.memory_used) >= required_memory:
            eligible.append(g)
    if not eligible:
        return None
    eligible.sort(key=lambda g: (g.mig_used_slices, g.temperature, g.usage))
    return eligible[0]

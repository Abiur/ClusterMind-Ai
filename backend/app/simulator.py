"""
GPU Telemetry Simulator.

Runs as an async background task, updating every GPU's live metrics every
2 seconds with random-but-realistic values, persisting each tick to
TelemetryHistory, and re-running the Health Agent so status/failure_risk
stay in sync with the simulated telemetry.

Also drives the Job queue lifecycle: newly submitted jobs sit as `queued`
for a short realistic wait, are promoted to `running`, and are finally
marked `completed` once their estimated runtime has elapsed — freeing the
memory/queue-slot/MIG-slice they were holding on their GPU(s).
"""
import asyncio
import random
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from .database import SessionLocal
from . import models
from .agents import health_agent, explain_agent, fairshare_agent

TICK_SECONDS = 2
QUEUE_WAIT = timedelta(seconds=6)  # simulated time a job spends "queued" before it starts running

# The ETA shown to the user (job.estimated_time) is in realistic-looking
# minutes (e.g. "11.4m"), but making a judge/demo viewer actually wait that
# many real minutes to see a job finish is far too slow for a live demo.
# SIM_TIME_ACCELERATION compresses wall-clock time so jobs still *display*
# a believable ETA while actually completing several times faster — e.g. an
# 11-minute ETA finishes in well under a minute of real time.
SIM_TIME_ACCELERATION = 15.0

# How much a GPU's failure_risk jumps when a job fails on it — simulates a
# real hardware fault making the node look riskier to the Health Agent.
FAILURE_RISK_BUMP = (8.0, 18.0)

RANGES = {
    "temperature": (45, 96),
    "usage": (0, 100),
    "power": (30, 350),
    "queue": (0, 12),
}

# --- Chaos Mode: random hardware-failure injection for resilience demos ---
# Toggled via POST /demo/chaos/{start,stop}. When enabled, every tick has a
# small chance of slamming a random GPU straight into an overheat/overload
# spike, simulating an unpredictable real-world hardware fault instead of
# the smooth, organic drift _drift() normally produces. Lets a judge watch
# the Health/Scheduler agents react to genuinely unscripted failures live.
CHAOS_STATE = {"enabled": False, "events": 0}
CHAOS_SPIKE_CHANCE = 0.35  # probability *per tick* that chaos mode fires an event
CHAOS_KINDS = ("overheat_spike", "overload_spike", "power_surge", "ecc_burst")


def _chaos_tick(db: Session, now: datetime) -> None:
    """Runs once per simulator tick when chaos mode is enabled. Picks a
    random live GPU and slams it with a random failure mode, then lets the
    normal health_agent re-assessment (later in the same tick) react to it
    exactly like a real unexpected fault."""
    if not CHAOS_STATE["enabled"] or random.random() > CHAOS_SPIKE_CHANCE:
        return
    gpus = db.query(models.GPU).all()
    if not gpus:
        return
    gpu = random.choice(gpus)
    kind = random.choice(CHAOS_KINDS)

    if kind == "overheat_spike":
        gpu.temperature = min(99.0, gpu.temperature + random.uniform(18, 32))
        gpu.usage = min(100.0, gpu.usage + random.uniform(10, 25))
    elif kind == "overload_spike":
        gpu.usage = min(100.0, gpu.usage + random.uniform(30, 45))
        gpu.queue_length = min(12, gpu.queue_length + random.randint(3, 6))
    elif kind == "power_surge":
        gpu.power = min(400.0, gpu.power + random.uniform(80, 150))
        gpu.temperature = min(99.0, gpu.temperature + random.uniform(8, 16))
    elif kind == "ecc_burst":
        gpu.ecc_errors += random.randint(3, 9)
        gpu.temperature = min(99.0, gpu.temperature + random.uniform(5, 12))

    CHAOS_STATE["events"] += 1
    db.add(
        models.DecisionLog(
            decision_type="chaos",
            decision=f"⚡ Chaos event: {kind.replace('_', ' ')} on {gpu.name}",
            explanation=(
                f"Chaos Mode injected an unscripted '{kind.replace('_', ' ')}' fault onto {gpu.name} "
                f"at {now.strftime('%H:%M:%S')} — watch the Health & Scheduler agents react in real time."
            ),
            confidence=100.0,
        )
    )


def _drift(current: float, lo: float, hi: float, max_step: float) -> float:
    """Random-walk a value within [lo, hi] so telemetry looks organic rather
    than fully random each tick."""
    step = random.uniform(-max_step, max_step)
    new_val = current + step
    return max(lo, min(hi, new_val))


def _tick_gpus(db: Session, now: datetime) -> None:
    gpus = db.query(models.GPU).all()

    for gpu in gpus:
        # Usage drives temperature and power (real GPUs heat up and draw more
        # power under load) instead of every metric random-walking
        # independently — this keeps the "critical" status believable instead
        # of an artifact of uncorrelated noise.
        gpu.usage = round(_drift(gpu.usage, *RANGES["usage"], 12), 1)

        usage_pull = 45 + (gpu.usage / 100) * 48  # target temp implied by current load
        gpu.temperature = round(_drift(gpu.temperature, *RANGES["temperature"], 3) * 0.5 + usage_pull * 0.5, 1)

        power_pull = 40 + (gpu.usage / 100) * 300  # target power implied by current load
        gpu.power = round(_drift(gpu.power, *RANGES["power"], 15) * 0.5 + power_pull * 0.5, 1)

        gpu.queue_length = max(0, min(12, gpu.queue_length + random.choice([-1, 0, 0, 1])))

        mem_pct = _drift(
            (gpu.memory_used / gpu.memory_total * 100) if gpu.memory_total else 0, 0, 100, 8
        )
        gpu.memory_used = round(gpu.memory_total * mem_pct / 100, 1)

        gpu.is_idle = gpu.usage < 5.0
        if not gpu.is_idle:
            gpu.last_active = now

        # --- real-world telemetry: uptime always climbs, ECC errors occasionally tick up ---
        gpu.uptime_hours = round(gpu.uptime_hours + TICK_SECONDS / 3600, 3)
        if gpu.status == "critical" and random.random() < 0.08:
            gpu.ecc_errors += random.randint(1, 3)
        elif random.random() < 0.01:
            gpu.ecc_errors += 1

        risk, reason, _ = health_agent.assess(gpu)
        gpu.failure_risk = risk
        gpu.status = health_agent.status_from_risk(risk)
        gpu.health = gpu.status
        gpu.updated_at = now

        db.add(
            models.TelemetryHistory(
                gpu_id=gpu.id,
                temperature=gpu.temperature,
                usage=gpu.usage,
                memory=gpu.memory_used,
                power=gpu.power,
                created_at=now,
            )
        )


def _release_job_resources(db: Session, job: models.Job) -> None:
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


def _dependency_status(db: Session, job: models.Job):
    """Returns ('ready', None) | ('waiting', None) | ('blocked', reason) for a
    job's dependency, or ('ready', None) if it has none."""
    if not job.depends_on_job_id:
        return "ready", None
    dep = db.query(models.Job).filter(models.Job.id == job.depends_on_job_id).first()
    if not dep:
        return "ready", None  # dependency vanished somehow; don't block forever
    if dep.status == "completed":
        return "ready", None
    if dep.status in ("failed", "cancelled", "preempted"):
        return "blocked", f"Dependency job #{dep.id} ('{dep.job_name}') ended as '{dep.status}'."
    return "waiting", None


def _tick_jobs(db: Session, now: datetime) -> None:
    active_jobs = db.query(models.Job).filter(models.Job.status.in_(["queued", "running"])).all()

    # Group still-queued jobs by their primary GPU so we can stagger
    # promotion order by queue_rank — this is what makes drag-and-drop
    # reordering in the UI have a real, visible effect on the countdown.
    queued_by_gpu: dict[int, list[models.Job]] = {}
    for job in active_jobs:
        if job.status == "queued":
            gpu_key = job.assigned_gpu or -1
            queued_by_gpu.setdefault(gpu_key, []).append(job)

    for gpu_key, jlist in queued_by_gpu.items():
        jlist.sort(key=lambda j: (j.queue_rank if j.queue_rank is not None else 1_000_000, j.submitted_at))
        for position, job in enumerate(jlist):
            dep_state, dep_reason = _dependency_status(db, job)
            if dep_state == "blocked":
                _release_job_resources(db, job)
                job.status = "cancelled"
                job.completed_at = now
                job.failure_note = dep_reason
                db.add(
                    models.DecisionLog(
                        decision_type="scheduler",
                        decision=f"Job '{job.job_name}' cancelled — dependency failed",
                        explanation=dep_reason or "",
                        confidence=100.0,
                    )
                )
                continue
            if dep_state == "waiting":
                continue  # still blocked on an upstream job; don't even start the queue countdown pressure

            stagger = timedelta(seconds=position * 3)  # each position back in the (reordered) queue waits a bit longer
            if now - job.submitted_at >= QUEUE_WAIT + stagger:
                job.status = "running"
                job.started_at = now
                db.add(
                    models.DecisionLog(
                        decision_type="scheduler",
                        decision=f"Job '{job.job_name}' started running",
                        explanation=f"'{job.job_name}' left the queue after waiting {QUEUE_WAIT.seconds}s and is now running on GPU #{job.assigned_gpu}.",
                        confidence=100.0,
                    )
                )

    for job in active_jobs:
        if job.status != "running":
            continue
        started = job.started_at or job.submitted_at
        elapsed_minutes = ((now - started).total_seconds() / 60) * SIM_TIME_ACCELERATION
        if elapsed_minutes >= max(job.estimated_time, 0.1):
            _release_job_resources(db, job)
            job.completed_at = now

            # ML-driven outcome roll: a job predicted at e.g. 87% success
            # has ~13% chance of landing on "failed" instead of
            # "completed" — a realistic simulation of hardware faults the
            # model couldn't fully predict, rather than a scripted always-
            # succeeds demo.
            success_chance = max(0.0, min(100.0, job.predicted_success_pct or 100.0))
            roll = random.uniform(0, 100)
            primary_gpu_id = job.assigned_gpu or (
                int(job.assigned_gpus.split(",")[0]) if job.assigned_gpus else None
            )
            primary_gpu = (
                db.query(models.GPU).filter(models.GPU.id == primary_gpu_id).first()
                if primary_gpu_id
                else None
            )

            if roll < (100.0 - success_chance) and primary_gpu is not None:
                job.status = "failed"
                risk_before = primary_gpu.failure_risk
                bump = random.uniform(*FAILURE_RISK_BUMP)
                primary_gpu.failure_risk = round(min(100.0, primary_gpu.failure_risk + bump), 1)
                primary_gpu.status = health_agent.status_from_risk(primary_gpu.failure_risk)
                primary_gpu.health = primary_gpu.status
                primary_gpu.updated_at = now

                mem_pct = (
                    (primary_gpu.memory_used / primary_gpu.memory_total * 100.0)
                    if primary_gpu.memory_total
                    else None
                )
                note = explain_agent.explain_job_failure(
                    job.job_name,
                    primary_gpu.name,
                    success_chance,
                    risk_before,
                    primary_gpu.failure_risk,
                    temperature=primary_gpu.temperature,
                    usage=primary_gpu.usage,
                    memory_pct=mem_pct,
                )
                job.failure_note = note

                db.add(
                    models.DecisionLog(
                        decision_type="health",
                        decision=f"Job '{job.job_name}' failed on {primary_gpu.name}",
                        explanation=note,
                        confidence=round(100.0 - success_chance, 1),
                    )
                )
            else:
                job.status = "completed"
                db.add(
                    models.DecisionLog(
                        decision_type="scheduler",
                        decision=f"Job '{job.job_name}' completed",
                        explanation=(
                            f"'{job.job_name}' finished after {job.estimated_time:.1f}m — resources released "
                            f"back to the pool. ML predicted {success_chance:.0f}% success — outcome matched."
                        ),
                        confidence=100.0,
                    )
                )


def tick(db: Session) -> None:
    now = datetime.utcnow()
    _chaos_tick(db, now)
    _tick_gpus(db, now)
    _tick_jobs(db, now)
    fairshare_agent.regenerate_karma()
    db.commit()


async def run_simulator():
    """Entry point launched as an asyncio background task at startup."""
    # Imported lazily to avoid a circular import (routes.websocket imports
    # routes.dashboard, which doesn't touch simulator — but keeping this
    # import local to the loop keeps module load order safe either way).
    from .ws_manager import manager
    from .routes.websocket import _snapshot

    while True:
        db = SessionLocal()
        try:
            tick(db)
            snapshot = _snapshot(db)
        finally:
            db.close()
        await manager.broadcast(snapshot)
        await asyncio.sleep(TICK_SECONDS)

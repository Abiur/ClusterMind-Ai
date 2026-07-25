"""
SQLAlchemy ORM models for ClusterMind AI.
Tables: GPUs, Jobs, Predictions, Optimization, TelemetryHistory, DecisionLogs
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from .database import Base


class GPU(Base):
    __tablename__ = "gpus"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    cluster = Column(String, default="Dhaka-DC", nullable=False)
    temperature = Column(Float, default=45.0)
    usage = Column(Float, default=0.0)
    memory_total = Column(Float, default=80.0)
    memory_used = Column(Float, default=0.0)
    power = Column(Float, default=30.0)
    status = Column(String, default="healthy")  # healthy | warning | critical
    health = Column(String, default="healthy")
    failure_risk = Column(Float, default=2.0)
    queue_length = Column(Integer, default=0)
    is_idle = Column(Boolean, default=False)
    last_active = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # --- v2.0: real-world telemetry fields ---
    driver_version = Column(String, default="535.129.03")
    firmware_version = Column(String, default="96.00.9A.00.02")
    uptime_hours = Column(Float, default=0.0)
    ecc_errors = Column(Integer, default=0)

    # --- v2.0: MIG (Multi-Instance GPU) partitioning simulation ---
    mig_enabled = Column(Boolean, default=False)
    mig_total_slices = Column(Integer, default=7)
    mig_used_slices = Column(Integer, default=0)

    jobs = relationship("Job", back_populates="gpu")


class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True, index=True)
    job_name = Column(String, nullable=False)
    required_memory = Column(Float, default=4.0)
    priority = Column(String, default="normal")  # low | normal | high | critical
    status = Column(String, default="queued")  # queued | running | completed | failed
    assigned_gpu = Column(Integer, ForeignKey("gpus.id"), nullable=True)
    assigned_gpus = Column(String, default="")  # comma-separated GPU ids for multi-GPU jobs
    job_type = Column(String, default="balanced")  # balanced | memory-heavy | latency-critical | mig-slice
    estimated_time = Column(Float, default=0.0)  # minutes
    submitted_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime, nullable=True)  # when it left the queue and started running
    completed_at = Column(DateTime, nullable=True)
    mig_slices = Column(Integer, default=0)  # >0 if this job runs on a MIG slice rather than a whole GPU

    # --- v4.0: ML-driven outcome simulation ---
    # The ML success probability predicted by the Scheduler Agent's job-success
    # model at submission time. The simulator uses this to roll a realistic
    # chance of the job actually failing (hardware fault) once it finishes
    # running, and the Dashboard uses it to compute "Prediction Accuracy".
    predicted_success_pct = Column(Float, default=100.0)
    failure_note = Column(String, nullable=True)  # set if the job failed, explains why

    # --- Fair-Share Agent: which team/project this job counts against ---
    team_id = Column(Integer, ForeignKey("teams.id"), nullable=True)
    borrowed_over_quota = Column(Boolean, default=False)  # True if this job ran over the team's quota

    # --- v6.0: Auto-Priority Agent ---
    priority_reason = Column(String, nullable=True)  # why the priority is what it is (auto or manual override)
    priority_is_auto = Column(Boolean, default=False)  # True if priority was set by the auto-priority engine

    # --- v7.0: dependency chains + manual queue ordering + preemption ---
    depends_on_job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    queue_rank = Column(Integer, nullable=True)  # lower = promoted sooner; set via drag-and-drop reorder
    preempted_by_job_id = Column(Integer, nullable=True)  # if preempted, which job took its resources

    gpu = relationship("GPU", back_populates="jobs")


class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(Integer, primary_key=True, index=True)
    gpu_id = Column(Integer, ForeignKey("gpus.id"))
    failure_probability = Column(Float, default=0.0)
    reason = Column(String, default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class Optimization(Base):
    __tablename__ = "optimization"

    id = Column(Integer, primary_key=True, index=True)
    gpu_id = Column(Integer, ForeignKey("gpus.id"))
    estimated_saving = Column(Float, default=0.0)
    recommendation = Column(String, default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class TelemetryHistory(Base):
    __tablename__ = "telemetry_history"

    id = Column(Integer, primary_key=True, index=True)
    gpu_id = Column(Integer, ForeignKey("gpus.id"))
    temperature = Column(Float)
    usage = Column(Float)
    memory = Column(Float)
    power = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow)


class DecisionLog(Base):
    __tablename__ = "decision_logs"

    id = Column(Integer, primary_key=True, index=True)
    decision_type = Column(String)  # scheduler | health | cost | explain | fairshare
    decision = Column(String)
    explanation = Column(String)
    confidence = Column(Float, default=0.0)
    # --- Decision Confidence Engine (see agents/confidence_engine.py) ---
    decision_status = Column(String, nullable=True)  # AUTO_EXECUTE | HUMAN_APPROVAL_REQUIRED
    created_at = Column(DateTime, default=datetime.utcnow)


class GPURequest(Base):
    """An operator's request to scale-out the cluster with a new GPU node.
    Operators can no longer add GPUs directly — every request lands here as
    'pending' until an admin reviews it. Admins can still add GPUs directly
    from the Admin Console (that path bypasses this queue entirely)."""

    __tablename__ = "gpu_requests"

    id = Column(Integer, primary_key=True, index=True)
    requested_by = Column(String, nullable=False)  # operator id/name
    model_name = Column(String, nullable=False)
    cluster = Column(String, default="Dhaka-DC", nullable=False)
    memory_total = Column(Float, default=80.0)
    note = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending | approved | rejected
    admin_online_at_request = Column(Boolean, default=True)
    reviewed_by = Column(String, nullable=True)
    review_note = Column(String, nullable=True)
    gpu_id = Column(Integer, ForeignKey("gpus.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    reviewed_at = Column(DateTime, nullable=True)


class ApprovalRequest(Base):
    """Human Approval Queue.

    Any AI decision generated by the Health Agent, Scheduler Agent, or
    Optimization Agent whose Decision Confidence Engine score falls below
    the AUTO_EXECUTE threshold (see agents/confidence_engine.py) is
    automatically filed here as 'pending' until a human reviewer approves
    or rejects it via POST /approval/{id}/approve|reject."""

    __tablename__ = "approval_requests"

    id = Column(Integer, primary_key=True, index=True)
    action = Column(String, nullable=False)
    reason = Column(String, default="")
    confidence = Column(Float, default=0.0)
    status = Column(String, default="pending")  # pending | approved | rejected
    # Which agent produced the low-confidence decision (health | scheduler |
    # optimization | ...). Not part of the originally requested field list,
    # but kept nullable so it's purely additive and never required.
    agent = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    reviewed_at = Column(DateTime, nullable=True)
    reviewer = Column(String, nullable=True)
    # JSON-encoded list of alternatives the originating agent considered
    # before landing on `action` (e.g. rejected GPU candidates for the
    # Scheduler Agent, or the "no action" side of an action/no-action call
    # for Health/Cost). Each item looks like:
    #   {"label": str, "detail": str, "selected": bool}
    # Nullable and purely additive so older rows (and the fallback JSON
    # `POST /approval/create` payload) keep working without it.
    choices = Column(String, nullable=True)


class Team(Base):
    """A team/project with a GPU quota, inspired by Run:ai's project & quota
    model — but unlike Run:ai's enterprise dashboards, every quota decision
    here is narrated in plain language by the Fair-Share Agent + Explain
    Agent so operators understand *why* a job was queued or borrowed
    capacity, not just that it was."""

    __tablename__ = "teams"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False, unique=True)
    gpu_quota = Column(Float, default=2.0)  # "deserved" concurrent GPU-equivalents
    priority_weight = Column(Float, default=1.0)  # higher = wins contested borrowing
    created_at = Column(DateTime, default=datetime.utcnow)

"""
Pydantic schemas for ClusterMind AI API request/response bodies.
"""
import json
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, ConfigDict, Field, field_validator


class GPUOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    cluster: str
    temperature: float
    usage: float
    memory_total: float
    memory_used: float
    power: float
    status: str
    health: str
    failure_risk: float
    queue_length: int
    is_idle: bool
    last_active: datetime
    updated_at: datetime
    driver_version: str = "535.129.03"
    firmware_version: str = "96.00.9A.00.02"
    uptime_hours: float = 0.0
    ecc_errors: int = 0
    mig_enabled: bool = False
    mig_total_slices: int = 7
    mig_used_slices: int = 0


class GPUCreate(BaseModel):
    model_config = ConfigDict(protected_namespaces=())
    name: Optional[str] = None
    model_name: str = "NVIDIA A100 80GB"
    cluster: str = "Dhaka-DC"
    memory_total: float = 80.0


class MigRequest(BaseModel):
    enabled: bool
    slices: Optional[int] = Field(default=7, description="Number of MIG instances to partition this GPU into")


class WhatIfRequest(BaseModel):
    scenario: str = Field(description="overheat | overload | reset")


class WhatIfResult(BaseModel):
    gpu: GPUOut
    triggered: str
    risk_before: float
    risk_after: float
    status_before: str
    status_after: str
    agent_reaction: str


class GPURequestCreate(BaseModel):
    model_config = ConfigDict(protected_namespaces=())
    requested_by: str
    model_name: str = "NVIDIA A100 80GB"
    cluster: str = "Dhaka-DC"
    memory_total: float = 80.0
    note: Optional[str] = None


class GPURequestReview(BaseModel):
    reviewed_by: str
    review_note: Optional[str] = None


class GPURequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, protected_namespaces=())
    id: int
    requested_by: str
    model_name: str
    cluster: str
    memory_total: float
    note: Optional[str] = None
    status: str
    admin_online_at_request: bool
    reviewed_by: Optional[str] = None
    review_note: Optional[str] = None
    gpu_id: Optional[int] = None
    created_at: datetime
    reviewed_at: Optional[datetime] = None


class GPURequestSubmitResponse(BaseModel):
    request: GPURequestOut
    admin_online: bool
    message: str


class WeightsIn(BaseModel):
    temperature: Optional[float] = None
    usage: Optional[float] = None
    memory: Optional[float] = None
    queue: Optional[float] = None
    risk: Optional[float] = None


class WeightsOut(BaseModel):
    temperature: float
    usage: float
    memory: float
    queue: float
    risk: float


class ClusterOut(BaseModel):
    cluster: str
    total_gpus: int
    healthy_gpus: int
    warning_gpus: int
    critical_gpus: int
    average_temperature: float
    average_usage: float
    total_queue: int


class JobCreate(BaseModel):
    job_name: str
    required_memory: float = Field(gt=0)
    priority: str = "normal"  # low | normal | high | critical | auto
    gpu_count: int = 1
    job_type: Optional[str] = None
    cluster: Optional[str] = None
    use_mig: bool = False
    team_id: Optional[int] = None
    depends_on_job_id: Optional[int] = None


class JobPriorityUpdate(BaseModel):
    priority: str = Field(description="low | normal | high | critical | auto")
    changed_by: Optional[str] = None


class JobReorderEntry(BaseModel):
    job_id: int
    rank: int


class JobReorderRequest(BaseModel):
    order: List[JobReorderEntry]


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    job_name: str
    required_memory: float
    priority: str
    status: str
    assigned_gpu: Optional[int]
    assigned_gpus: Optional[str] = ""
    job_type: Optional[str] = "balanced"
    estimated_time: float
    submitted_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime]
    mig_slices: int = 0
    predicted_success_pct: float = 100.0
    failure_note: Optional[str] = None
    team_id: Optional[int] = None
    borrowed_over_quota: bool = False
    priority_reason: Optional[str] = None
    priority_is_auto: bool = False
    depends_on_job_id: Optional[int] = None
    queue_rank: Optional[int] = None
    preempted_by_job_id: Optional[int] = None


class TeamCreate(BaseModel):
    name: str
    gpu_quota: float = Field(default=2.0, gt=0)
    priority_weight: float = Field(default=1.0, gt=0)


class TeamOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    gpu_quota: float
    priority_weight: float
    created_at: datetime


class TeamUsageOut(BaseModel):
    team: TeamOut
    active_gpu_equiv: float
    quota_utilization_pct: float
    active_jobs: int
    borrowed_jobs_today: int
    karma_balance: float = 10.0
    karma_max: float = 10.0


class PredictionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    gpu_id: int
    failure_probability: float
    reason: str
    created_at: datetime


class OptimizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    gpu_id: int
    estimated_saving: float
    recommendation: str
    created_at: datetime


class DecisionLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    decision_type: str
    decision: str
    explanation: str
    confidence: float
    decision_status: Optional[str] = None
    created_at: datetime


class ApprovalChoice(BaseModel):
    """One alternative the originating agent weighed before landing on its
    final action — e.g. a rejected GPU candidate for the Scheduler Agent, or
    the "no action" side of an action/no-action call for Health/Cost."""

    label: str
    detail: str = ""
    selected: bool = False


class ApprovalRequestCreate(BaseModel):
    action: str
    reason: str = ""
    confidence: float
    agent: Optional[str] = None
    choices: Optional[List[ApprovalChoice]] = None

    @field_validator("choices", mode="before")
    @classmethod
    def _parse_choices(cls, v):
        if isinstance(v, str):
            if not v.strip():
                return None
            return json.loads(v)
        return v


class ApprovalRequestReview(BaseModel):
    reviewer: str


class ApprovalRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    action: str
    reason: str
    confidence: float
    status: str
    agent: Optional[str] = None
    created_at: datetime
    reviewed_at: Optional[datetime] = None
    reviewer: Optional[str] = None
    # Backward-compatible: rows written before this field existed (or by the
    # POST /approval/create fallback without choices) simply carry None here.
    choices: Optional[List[ApprovalChoice]] = None

    @field_validator("choices", mode="before")
    @classmethod
    def _parse_choices(cls, v):
        """The DB column stores this as a JSON-encoded string (SQLite has no
        native JSON type in this project's model layer); decode it here so
        the API always returns a real list to clients. Missing/blank/invalid
        values degrade gracefully to None instead of raising, so an older
        row can never break this endpoint."""
        if v is None:
            return None
        if isinstance(v, str):
            if not v.strip():
                return None
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return None
        return v


class AgreementRateOut(BaseModel):
    """AI-Human Agreement Rate — how often human reviewers accept the AI's
    recommendation on items filed to the Human Approval Queue.
    agreement_rate = accepted / total_reviewed * 100 (0 when nothing reviewed yet)."""

    agreement_rate: float
    accepted: int
    rejected: int
    total_reviewed: int
    pending: int


class DecisionConfidenceOut(BaseModel):
    """Decision Confidence Overview — aggregated across every AI decision
    that has been routed through the Decision Confidence Engine (see
    agents/confidence_engine.py), sourced from the DecisionLog table.

    average_confidence = mean confidence score across all scored decisions
    auto_executed_count = decisions classified AUTO_EXECUTE (confidence >= threshold)
    pending_approvals = items still awaiting human review in the Approval Queue
    """

    average_confidence: float
    auto_executed_count: int
    human_approval_count: int
    pending_approvals: int
    total_decisions: int


class SchedulerRequest(BaseModel):
    job_name: str
    priority: str = "normal"
    required_memory: float = Field(gt=0)
    gpu_count: int = 1
    job_type: Optional[str] = None
    cluster: Optional[str] = None


class CandidateDebug(BaseModel):
    gpu_id: int
    name: str
    rule_score: float
    ml_success_pct: float
    final_score: float


class WhyNotEntry(BaseModel):
    gpu_id: int
    name: str
    explanation: str


class AgentTraceStep(BaseModel):
    agent: str  # fairshare | scheduler | health | cost | explain
    label: str
    status: str  # pass | warn | fail | info
    detail: str
    score: Optional[float] = None  # confidence/risk/percentage shown on the step, if applicable


class PreemptedJobInfo(BaseModel):
    job_id: int
    job_name: str
    previous_priority: str
    gpu_id: int
    gpu_name: str


class SchedulerResult(BaseModel):
    recommended_gpu: Optional[int]
    gpu_name: Optional[str]
    split_gpu_ids: List[int] = []
    split_gpu_names: List[str] = []
    job_type: str = "balanced"
    reason: str
    confidence: float
    estimated_time: float
    explanation: str
    job_id: Optional[int] = None
    candidates_debug: List[CandidateDebug] = []
    why_not_others: List[WhyNotEntry] = []
    cross_cluster_used: bool = False
    ml_confidence_pct: Optional[float] = None
    fairshare_note: Optional[str] = None
    agent_trace: List[AgentTraceStep] = []
    preempted_jobs: List[PreemptedJobInfo] = []


class DemoScenarioRequest(BaseModel):
    """Payload for the hackathon 'Run Auto Decision' / 'Run Human Approval
    Decision' demo buttons on the Live Demo page."""

    gpu_id: Optional[int] = None


class DemoScenarioResult(BaseModel):
    """Result of a live demo scenario run — always produced by feeding a
    real decision through the real Decision Confidence Engine (see
    agents/confidence_engine.py), never a hand-scripted response."""

    scenario: str  # "auto_execute" | "human_approval"
    gpu_id: int
    gpu_name: str
    action: str
    reason: str
    confidence: float
    decision_status: str
    sent_to_approval_queue: bool
    approval_request_id: Optional[int] = None
    narrative: str
    agent_trace: List[AgentTraceStep] = []


class FailureDemoRequest(BaseModel):
    steps: int = Field(default=10, ge=3, le=30)
    temp_step: float = Field(default=4.5, description="°C added per simulated step")
    usage_step: float = Field(default=6.0, description="% usage added per simulated step")


class FailureDemoPoint(BaseModel):
    step: int
    temperature: float
    usage: float
    risk: float
    status: str  # healthy | warning | critical


class FailureDemoResult(BaseModel):
    gpu_id: int
    gpu_name: str
    trace: List[FailureDemoPoint]
    warning_step: Optional[int] = None
    critical_step: Optional[int] = None
    lead_time_seconds: Optional[float] = None
    seconds_per_step: float
    narrative: str


class PredictRequest(BaseModel):
    gpu_id: Optional[int] = None  # if None, run for all GPUs


class OptimizeRequest(BaseModel):
    gpu_id: Optional[int] = None


class ExplainRequest(BaseModel):
    decision_type: str
    decision: str
    context: Optional[dict] = None


class ExplainResult(BaseModel):
    explanation: str
    confidence: float


class ChatStep(BaseModel):
    """One line of the AI Assistant's visible reasoning trace — mirrors the
    AgentTraceStep pattern used by the Scheduler so the chat widget can
    animate its own 'thinking' the same way the full-screen scheduler
    takeover does."""
    label: str
    detail: str


class ChatRequest(BaseModel):
    message: str
    session_id: Optional[str] = None


class ChatResponse(BaseModel):
    reply: str
    intent: str
    steps: List[ChatStep] = []
    action: Optional[str] = None  # e.g. "job_submitted" | "job_cancelled"
    job: Optional[JobOut] = None
    suggestions: List[str] = []


class SimulateRequest(BaseModel):
    ticks: int = 1


class DashboardStats(BaseModel):
    total_gpus: int
    healthy_gpus: int
    warning_gpus: int
    critical_gpus: int
    active_jobs: int
    idle_gpus: int
    money_saved_today: float
    average_temperature: float
    gpus_shutdown_recommended_today: int = 0
    prediction_accuracy_pct: Optional[float] = None
    evaluated_job_count: int = 0
    failed_jobs_today: int = 0


class DashboardOut(BaseModel):
    stats: DashboardStats
    gpus: List[GPUOut]
    recent_predictions: List[PredictionOut]
    recent_decisions: List[DecisionLogOut]

import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
export const WS_BASE_URL = API_BASE_URL.replace(/^http/, "ws");

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

export interface GPU {
  id: number;
  name: string;
  cluster: string;
  temperature: number;
  usage: number;
  memory_total: number;
  memory_used: number;
  power: number;
  status: "healthy" | "warning" | "critical";
  health: string;
  failure_risk: number;
  queue_length: number;
  is_idle: boolean;
  last_active: string;
  updated_at: string;
  driver_version: string;
  firmware_version: string;
  uptime_hours: number;
  ecc_errors: number;
  mig_enabled: boolean;
  mig_total_slices: number;
  mig_used_slices: number;
}

export interface Prediction {
  id: number;
  gpu_id: number;
  failure_probability: number;
  reason: string;
  created_at: string;
}

export interface OptimizationRec {
  id: number;
  gpu_id: number;
  estimated_saving: number;
  recommendation: string;
  created_at: string;
}

export interface DecisionLog {
  id: number;
  decision_type: string;
  decision: string;
  explanation: string;
  confidence: number;
  created_at: string;
}

export interface ApprovalChoice {
  label: string;
  detail: string;
  selected: boolean;
}

export interface ApprovalRequest {
  id: number;
  action: string;
  reason: string;
  confidence: number;
  status: "pending" | "approved" | "rejected";
  agent: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewer: string | null;
  choices?: ApprovalChoice[] | null;
}

export interface AgreementRate {
  agreement_rate: number;
  accepted: number;
  rejected: number;
  total_reviewed: number;
  pending: number;
}

export interface DecisionConfidence {
  average_confidence: number;
  auto_executed_count: number;
  human_approval_count: number;
  pending_approvals: number;
  total_decisions: number;
}

export interface DemoScenarioResult {
  scenario: "auto_execute" | "human_approval";
  gpu_id: number;
  gpu_name: string;
  action: string;
  reason: string;
  confidence: number;
  decision_status: string;
  sent_to_approval_queue: boolean;
  approval_request_id: number | null;
  narrative: string;
  agent_trace: AgentTraceStep[];
}

export interface DashboardStats {
  total_gpus: number;
  healthy_gpus: number;
  warning_gpus: number;
  critical_gpus: number;
  active_jobs: number;
  idle_gpus: number;
  money_saved_today: number;
  average_temperature: number;
  gpus_shutdown_recommended_today: number;
  prediction_accuracy_pct: number | null;
  evaluated_job_count: number;
  failed_jobs_today: number;
}

export interface DashboardData {
  stats: DashboardStats;
  gpus: GPU[];
  recent_predictions: Prediction[];
  recent_decisions: DecisionLog[];
}

export interface CandidateDebug {
  gpu_id: number;
  name: string;
  rule_score: number;
  ml_success_pct: number;
  final_score: number;
}

export interface WhyNotEntry {
  gpu_id: number;
  name: string;
  explanation: string;
}

export interface AgentTraceStep {
  agent: "fairshare" | "scheduler" | "health" | "cost" | "explain";
  label: string;
  status: "pass" | "warn" | "fail" | "info";
  detail: string;
  score: number | null;
}

export interface PreemptedJobInfo {
  job_id: number;
  job_name: string;
  previous_priority: string;
  gpu_id: number;
  gpu_name: string;
}

export interface SchedulerResult {
  recommended_gpu: number | null;
  gpu_name: string | null;
  split_gpu_ids: number[];
  split_gpu_names: string[];
  job_type: string;
  reason: string;
  confidence: number;
  estimated_time: number;
  explanation: string;
  job_id?: number | null;
  candidates_debug: CandidateDebug[];
  why_not_others: WhyNotEntry[];
  cross_cluster_used: boolean;
  ml_confidence_pct: number | null;
  fairshare_note?: string | null;
  agent_trace: AgentTraceStep[];
  preempted_jobs: PreemptedJobInfo[];
}

export interface FailureDemoPoint {
  step: number;
  temperature: number;
  usage: number;
  risk: number;
  status: "healthy" | "warning" | "critical";
}

export interface FailureDemoResult {
  gpu_id: number;
  gpu_name: string;
  trace: FailureDemoPoint[];
  warning_step: number | null;
  critical_step: number | null;
  lead_time_seconds: number | null;
  seconds_per_step: number;
  narrative: string;
}

export interface WowMomentStep {
  step: number;
  temperature: number;
  usage: number;
  risk: number;
  status: "healthy" | "warning" | "critical";
}

export interface MigratedJobInfo {
  job_id: number;
  job_name: string;
  from_gpu_id: number;
  from_gpu_name: string;
  to_gpu_id: number;
  to_gpu_name: string;
}

export interface WowMomentResult {
  gpu_id: number;
  gpu_name: string;
  trace: WowMomentStep[];
  warning_step: number | null;
  critical_step: number | null;
  lead_time_seconds: number | null;
  migrated_jobs: MigratedJobInfo[];
  migration_target_gpu: string | null;
  migration_reason: string | null;
  narrative: string;
  agent_trace: AgentTraceStep[];
}

export interface ChaosStatus {
  enabled: boolean;
  events: number;
}

export interface KarmaLedger {
  ledger: Record<string, number>;
  max_karma: number;
}

export interface Job {
  id: number;
  job_name: string;
  required_memory: number;
  priority: string;
  status: string;
  assigned_gpu: number | null;
  assigned_gpus: string;
  job_type: string;
  estimated_time: number;
  submitted_at: string;
  started_at: string | null;
  completed_at: string | null;
  mig_slices: number;
  predicted_success_pct: number;
  failure_note: string | null;
  team_id?: number | null;
  borrowed_over_quota?: boolean;
  priority_reason?: string | null;
  priority_is_auto?: boolean;
  depends_on_job_id?: number | null;
  queue_rank?: number | null;
  preempted_by_job_id?: number | null;
}

export interface TelemetryPoint {
  id: number;
  gpu_id: number;
  temperature: number;
  usage: number;
  memory: number;
  power: number;
  created_at: string;
}

export interface WhatIfResult {
  gpu: GPU;
  triggered: string;
  risk_before: number;
  risk_after: number;
  status_before: string;
  status_after: string;
  agent_reaction: string;
}

export interface Weights {
  temperature: number;
  usage: number;
  memory: number;
  queue: number;
  risk: number;
}

export interface ClusterStat {
  cluster: string;
  total_gpus: number;
  healthy_gpus: number;
  warning_gpus: number;
  critical_gpus: number;
  average_temperature: number;
  average_usage: number;
  total_queue: number;
}

export interface Team {
  id: number;
  name: string;
  gpu_quota: number;
  priority_weight: number;
  created_at: string;
}

export interface TeamUsage {
  team: Team;
  active_gpu_equiv: number;
  quota_utilization_pct: number;
  active_jobs: number;
  borrowed_jobs_today: number;
  karma_balance: number;
  karma_max: number;
}

export interface GPURequest {
  id: number;
  requested_by: string;
  model_name: string;
  cluster: string;
  memory_total: number;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  admin_online_at_request: boolean;
  reviewed_by: string | null;
  review_note: string | null;
  gpu_id: number | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface GPURequestSubmitResponse {
  request: GPURequest;
  admin_online: boolean;
  message: string;
}

export interface ChatStep {
  label: string;
  detail: string;
}

export interface ChatResponse {
  reply: string;
  intent: string;
  steps: ChatStep[];
  action?: "job_submitted" | "job_cancelled" | null;
  job?: Job | null;
  suggestions: string[];
}

export const endpoints = {
  gpus: (cluster?: string) => api.get<GPU[]>("/gpus", { params: { cluster } }),
  gpu: (id: number) => api.get<GPU>(`/gpus/${id}`),
  addGpu: (payload: { name?: string; model_name: string; cluster: string; memory_total: number }) =>
    api.post<GPU>("/gpus", payload),
  removeGpu: (id: number) => api.delete(`/gpus/${id}`),
  whatif: (id: number, scenario: "overheat" | "overload" | "reset" | "idle") =>
    api.post<WhatIfResult>(`/gpus/${id}/whatif`, { scenario }),
  predictFailureDemo: (id: number, payload?: { steps?: number; temp_step?: number; usage_step?: number }) =>
    api.post<FailureDemoResult>(`/gpus/${id}/predict-failure-demo`, payload ?? {}),
  toggleMig: (id: number, enabled: boolean, slices = 7) =>
    api.post<GPU>(`/gpus/${id}/mig`, { enabled, slices }),
  clusters: () => api.get<ClusterStat[]>("/clusters"),
  history: (gpuId?: number, limit = 60) =>
    api.get<TelemetryPoint[]>("/history", { params: { gpu_id: gpuId, limit } }),
  dashboard: () => api.get<DashboardData>("/dashboard"),
  predictions: () => api.get<Prediction[]>("/predictions"),
  predict: (gpu_id?: number) => api.post<Prediction[]>("/predict", { gpu_id }),
  optimizations: () => api.get<OptimizationRec[]>("/optimizations"),
  optimize: (gpu_id?: number) => api.post<OptimizationRec[]>("/optimize", { gpu_id }),
  logs: (params?: { decision_type?: string; q?: string }) =>
    api.get<DecisionLog[]>("/logs", { params }),
  scheduler: (payload: {
    job_name: string;
    priority: string;
    required_memory: number;
    gpu_count: number;
    job_type?: string;
    cluster?: string;
  }) => api.post<SchedulerResult>("/scheduler", payload),
  submitJob: (payload: {
    job_name: string;
    priority: string;
    required_memory: number;
    gpu_count: number;
    job_type?: string;
    cluster?: string;
    use_mig?: boolean;
    team_id?: number | null;
    depends_on_job_id?: number | null;
  }) => api.post<SchedulerResult>("/jobs", payload),
  jobs: () => api.get<Job[]>("/jobs"),
  cancelJob: (id: number) => api.delete(`/jobs/${id}`),
  updateJobPriority: (id: number, priority: string, changed_by?: string) =>
    api.patch<Job>(`/jobs/${id}/priority`, { priority, changed_by }),
  reorderJobs: (order: { job_id: number; rank: number }[]) =>
    api.patch<{ updated: number; skipped_not_queued_or_missing: number[] }>("/jobs/reorder", { order }),
  getWeights: () => api.get<Weights>("/scheduler/weights"),
  setWeights: (weights: Partial<Weights>) => api.post<Weights>("/scheduler/weights", weights),
  statistics: () => api.get("/statistics"),
  metrics: () => api.get("/metrics"),
  exportCsvUrl: () => `${API_BASE_URL}/reports/export.csv`,
  exportPdfUrl: () => `${API_BASE_URL}/reports/export.pdf`,
  teams: () => api.get<Team[]>("/teams"),
  teamsUsage: () => api.get<TeamUsage[]>("/teams/usage"),
  createTeam: (payload: { name: string; gpu_quota: number; priority_weight: number }) =>
    api.post<Team>("/teams", payload),
  deleteTeam: (id: number) => api.delete(`/teams/${id}`),
  modelMetrics: () => api.get("/model/metrics"),
  modelRetrain: () => api.post("/model/retrain"),
  requestGpu: (payload: { requested_by: string; model_name: string; cluster: string; memory_total: number; note?: string }) =>
    api.post<GPURequestSubmitResponse>("/gpu-requests", payload),
  gpuRequests: (params?: { status?: string; requested_by?: string }) =>
    api.get<GPURequest[]>("/gpu-requests", { params }),
  approveGpuRequest: (id: number, reviewed_by: string, review_note?: string) =>
    api.post<GPURequest>(`/gpu-requests/${id}/approve`, { reviewed_by, review_note }),
  rejectGpuRequest: (id: number, reviewed_by: string, review_note?: string) =>
    api.post<GPURequest>(`/gpu-requests/${id}/reject`, { reviewed_by, review_note }),
  chat: (message: string, session_id?: string) =>
    api.post<ChatResponse>("/chat", { message, session_id }),
  adminHeartbeat: () => api.post("/admin/heartbeat"),
  adminPresence: () => api.get<{ admin_online: boolean }>("/admin/presence"),
  wowMoment: (payload?: { gpu_id?: number; steps?: number; temp_step?: number; usage_step?: number }) =>
    api.post<WowMomentResult>("/demo/wow-moment", payload ?? {}),
  chaosStart: () => api.post<ChaosStatus>("/demo/chaos/start"),
  chaosStop: () => api.post<ChaosStatus>("/demo/chaos/stop"),
  chaosStatus: () => api.get<ChaosStatus>("/demo/chaos/status"),
  chaosEvents: (limit = 15) => api.get<DecisionLog[]>("/demo/chaos/events", { params: { limit } }),
  karmaLedger: () => api.get<KarmaLedger>("/demo/karma"),
  pendingApprovals: (agent?: string) =>
    api.get<ApprovalRequest[]>("/approval/pending", { params: { agent } }),
  approveDecision: (id: number, reviewer: string) =>
    api.post<ApprovalRequest>(`/approval/${id}/approve`, { reviewer }),
  rejectDecision: (id: number, reviewer: string) =>
    api.post<ApprovalRequest>(`/approval/${id}/reject`, { reviewer }),
  agreementRate: () => api.get<AgreementRate>("/analytics/agreement-rate"),
  decisionConfidence: () => api.get<DecisionConfidence>("/analytics/decision-confidence"),
  runAutoDecisionScenario: (gpu_id?: number) =>
    api.post<DemoScenarioResult>("/demo/scenario/auto-execute", { gpu_id }),
  runHumanApprovalScenario: (gpu_id?: number) =>
    api.post<DemoScenarioResult>("/demo/scenario/human-approval", { gpu_id }),
};

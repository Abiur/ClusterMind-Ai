import { useState, useEffect, useRef, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, type SchedulerResult } from "../lib/api";
import { trackJobId } from "../lib/useMyJobs";
import JobFlowLine from "../components/JobFlowLine";
import DecisionTreeDiagram from "../components/DecisionTreeDiagram";
import AgentTracePipeline from "../components/AgentTracePipeline";
import MyJobsPanel from "../components/MyJobsPanel";
import SchedulingOverlay, { type OverlayPhase } from "../components/SchedulingOverlay";
import { playSuccessSound, playErrorSound, playWarningSound } from "../lib/useSoundEffects";

const RESULT_CACHE_KEY = "clustermind_last_scheduler_result";
// Minimum time the full-screen "AI is working" takeover stays in its
// thinking animation before revealing the result — the real API call is
// near-instant, but a takeover that flashes for 40ms doesn't read as the AI
// having actually done anything, so we hold it open for a beat.
const MIN_THINKING_MS = 2600;

function loadCachedResult(): SchedulerResult | null {
  try {
    const raw = sessionStorage.getItem(RESULT_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function SchedulerPage() {
  const [jobName, setJobName] = useState("");
  const [priority, setPriority] = useState("auto");
  const [memory, setMemory] = useState(8);
  const [gpuCount, setGpuCount] = useState(1);
  const [jobType, setJobType] = useState("");
  const [cluster, setCluster] = useState("");
  const [useMig, setUseMig] = useState(false);
  const [dependsOn, setDependsOn] = useState<string>("");
  const [teamId, setTeamId] = useState<string>("");
  const [result, setResult] = useState<SchedulerResult | null>(() => loadCachedResult());
  const [isPreview, setIsPreview] = useState(false);
  const [flowKey, setFlowKey] = useState(0);
  const queryClient = useQueryClient();

  // Full-screen "AI Scheduler is working" takeover — only shown for real
  // submissions (never for Preview).
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayPhase, setOverlayPhase] = useState<OverlayPhase>("thinking");
  const [overlayResult, setOverlayResult] = useState<SchedulerResult | null>(null);
  const [overlayError, setOverlayError] = useState<string | null>(null);
  const thinkingStartedAt = useRef(0);

  const revealOverlay = (fn: () => void) => {
    const elapsed = Date.now() - thinkingStartedAt.current;
    const remaining = Math.max(0, MIN_THINKING_MS - elapsed);
    setTimeout(fn, remaining);
  };

  // Keep the last result around across page navigation — previously it
  // vanished the moment you left the Scheduler page.
  useEffect(() => {
    if (result) sessionStorage.setItem(RESULT_CACHE_KEY, JSON.stringify(result));
  }, [result]);

  const { data: clustersData } = useQuery({
    queryKey: ["clusters"],
    queryFn: () => endpoints.clusters(),
  });
  const clusters = clustersData?.data ?? [];

  const { data: jobsData } = useQuery({
    queryKey: ["jobs"],
    queryFn: () => endpoints.jobs(),
    refetchInterval: 4000,
  });
  const dependencyCandidates = (jobsData?.data ?? []).filter(
    (j) => j.status === "queued" || j.status === "running"
  );

  const { data: teamsData } = useQuery({
    queryKey: ["teams"],
    queryFn: () => endpoints.teams(),
  });
  const teams = teamsData?.data ?? [];

  const buildPayload = () => ({
    job_name: jobName,
    priority,
    required_memory: memory,
    gpu_count: gpuCount,
    job_type: jobType || undefined,
    cluster: cluster || undefined,
    use_mig: useMig,
    depends_on_job_id: dependsOn ? Number(dependsOn) : undefined,
    team_id: teamId ? Number(teamId) : undefined,
  });

  const previewMutation = useMutation({
    mutationFn: () => endpoints.scheduler(buildPayload()),
    onSuccess: (res) => {
      setResult(res.data);
      setIsPreview(true);
      setFlowKey((k) => k + 1);
      if (res.data.recommended_gpu == null) {
        toast.warning("No GPU fits this job right now — see the explanation below.");
      } else if (res.data.preempted_jobs.length > 0) {
        toast.warning(`This will preempt ${res.data.preempted_jobs.length} running job(s) — review before confirming.`, { duration: 6000 });
      } else {
        toast.info("Preview only — nothing submitted yet. Confirm to actually schedule it.");
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || "Preview failed.");
    },
  });

  const mutation = useMutation({
    mutationFn: () => endpoints.submitJob(buildPayload()),
    onSuccess: async (res) => {
      setResult(res.data);
      setIsPreview(false);
      setFlowKey((k) => k + 1);
      if (res.data.job_id != null) trackJobId(res.data.job_id);
      const preemptNote =
        res.data.preempted_jobs.length > 0 ? ` (preempted '${res.data.preempted_jobs[0].job_name}')` : "";
      toast.success(`Job assigned to ${res.data.gpu_name}${res.data.split_gpu_ids.length > 1 ? ` (+${res.data.split_gpu_ids.length - 1} more)` : ""}${preemptNote}`);
      playSuccessSound();

      // Fair-Share Agent feedback: if this job was submitted under a team and
      // borrowed over its quota, surface a clear toast so it's obvious the
      // fairshare logic actually fired (not just silently assigned).
      if (teamId && res.data.job_id != null) {
        try {
          const [jobsRes, usageRes] = await Promise.all([endpoints.jobs(), endpoints.teamsUsage()]);
          const submittedJob = jobsRes.data.find((j) => j.id === res.data.job_id);
          const usage = usageRes.data.find((u) => u.team.id === Number(teamId));
          if (submittedJob?.borrowed_over_quota) {
            toast.warning(
              `⚠️ Over quota — borrowed idle capacity (karma: ${usage?.karma_balance ?? "?"}/${usage?.karma_max ?? 10})`,
              { duration: 7000 }
            );
            playWarningSound();
          }
        } catch {
          // Non-critical — the job itself already submitted fine.
        }
      }

      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
      queryClient.invalidateQueries({ queryKey: ["logs"] });
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
      queryClient.invalidateQueries({ queryKey: ["teams"] });

      // Hold the robot's "thinking" animation open for its minimum duration,
      // then reveal which GPU it picked full-screen.
      revealOverlay(() => {
        setOverlayResult(res.data);
        setOverlayPhase("result");
      });
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail;
      const isFairshareHold = err?.response?.status === 409 && typeof detail === "string" && /quota|fair-share|idle capacity/i.test(detail);
      toast.error(
        isFairshareHold ? `🚦 Held by Fair-Share Agent — ${detail}` : detail || "No eligible GPU found for this job.",
        { duration: isFairshareHold ? 7000 : 4000 }
      );
      isFairshareHold ? playWarningSound() : playErrorSound();
      if (useMig && detail?.includes("MIG")) {
        toast.info("Enable MIG on a GPU first (GPU Cluster page → MIG icon on a card).", { duration: 6000 });
      }
      setResult(null);

      revealOverlay(() => {
        setOverlayError(detail || "No eligible GPU found for this job.");
        setOverlayPhase("error");
      });
    },
  });

  const handlePreview = (e: FormEvent) => {
    e.preventDefault();
    if (!jobName.trim()) {
      toast.error("Job name is required.");
      return;
    }
    previewMutation.mutate();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!jobName.trim()) {
      toast.error("Job name is required.");
      return;
    }
    // Kick off the full-screen "AI is working" takeover right away — it
    // stays in its thinking animation until the real result comes back
    // (see revealOverlay), so the robot never flashes off before the
    // scheduler has actually finished.
    thinkingStartedAt.current = Date.now();
    setOverlayResult(null);
    setOverlayError(null);
    setOverlayPhase("thinking");
    setOverlayOpen(true);
    mutation.mutate();
  };

  const closeOverlay = () => setOverlayOpen(false);

  return (
    <div className="flex flex-col gap-6 max-w-6xl">
      <div>
        <h1 className="page-title">AI Scheduler</h1>
        <p className="page-subtitle">
          Hybrid ranking: weighted rule score + ML success prediction. Lowest final score wins. Weights adjustable in Settings.
        </p>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <form onSubmit={handleSubmit} className="card-surface rounded p-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
              Job Name
            </label>
            <input
              value={jobName}
              onChange={(e) => setJobName(e.target.value)}
              className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
              placeholder="e.g. train-llm-70b"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
              >
                <option value="auto">Auto (recommended)</option>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
              {priority === "auto" && (
                <span className="font-label-xs text-[9px] text-on-surface-variant/60">
                  The Auto-Priority Agent will pick a level from job size, type, and queue load.
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                Job Type
              </label>
              <select
                value={jobType}
                onChange={(e) => setJobType(e.target.value)}
                className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
              >
                <option value="">Auto-detect</option>
                <option value="balanced">Balanced</option>
                <option value="memory-heavy">Memory-heavy</option>
                <option value="latency-critical">Latency-critical</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                Required Memory (GB)
              </label>
              <input
                type="number"
                min={1}
                value={memory}
                onChange={(e) => setMemory(Number(e.target.value))}
                className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                GPU Count (data-parallel)
              </label>
              <input
                type="number"
                min={1}
                max={4}
                value={gpuCount}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setGpuCount(v);
                  if (v > 1) setUseMig(false);
                }}
                className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
              />
            </div>
          </div>

          <label
            className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 cursor-pointer transition-all ${
              useMig ? "border-transparent" : "border-outline-variant hover:border-outline"
            }`}
            style={
              useMig
                ? { background: "linear-gradient(135deg, rgba(155,140,255,0.15), rgba(124,92,255,0.1))", borderColor: "rgba(155,140,255,0.4)" }
                : undefined
            }
          >
            <input
              type="checkbox"
              checked={useMig}
              disabled={gpuCount > 1}
              onChange={(e) => setUseMig(e.target.checked)}
              className="w-4 h-4 accent-primary shrink-0"
            />
            <span className="material-symbols-outlined text-[18px]" style={{ color: useMig ? "var(--color-mig)" : undefined }}>
              dashboard_customize
            </span>
            <span className="flex-1">
              <span className="font-label-sm text-[12px] block">Use MIG (share one physical GPU)</span>
              <span className="font-label-xs text-[9px] text-on-surface-variant/70 block mt-0.5">
                {gpuCount > 1
                  ? "Disabled — MIG only applies to single-GPU jobs."
                  : "Slices a MIG-enabled GPU into up to 7 isolated instances so small jobs run side-by-side instead of queuing."}
              </span>
            </span>
          </label>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[13px]">account_tree</span>
              Depends On (optional)
            </label>
            <select
              value={dependsOn}
              onChange={(e) => setDependsOn(e.target.value)}
              className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
            >
              <option value="">No dependency — run as soon as scheduled</option>
              {dependencyCandidates.map((j) => (
                <option key={j.id} value={j.id}>
                  #{j.id} {j.job_name} ({j.status})
                </option>
              ))}
            </select>
            {dependsOn && (
              <span className="font-label-xs text-[9px] text-on-surface-variant/60">
                This job will stay queued until #{dependsOn} completes. If it fails or is cancelled, this job is cancelled too.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[13px]">groups</span>
              Team (optional)
            </label>
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
            >
              <option value="">No team — skip Fair-Share Agent check</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (quota {t.gpu_quota} GPU-equiv)
                </option>
              ))}
            </select>
            {teamId && (
              <span className="font-label-xs text-[9px] text-on-surface-variant/60">
                The Fair-Share Agent will check this team's quota before scheduling — if over quota with idle
                capacity available it may borrow against karma, otherwise the job is held.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
              Preferred Cluster
            </label>
            <select
              value={cluster}
              onChange={(e) => setCluster(e.target.value)}
              className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none transition-colors"
            >
              <option value="">Any cluster (cross-cluster balancing)</option>
              {clusters.map((c) => (
                <option key={c.cluster} value={c.cluster}>
                  {c.cluster}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={handlePreview}
              disabled={previewMutation.isPending}
              className="flex-1 bg-surface-container-high text-on-surface font-label-sm font-bold py-3 rounded uppercase tracking-[0.15em] flex items-center justify-center gap-2 hover:bg-surface-container-highest transition-all btn-interactive disabled:opacity-60 border border-outline-variant"
            >
              <span className="material-symbols-outlined text-[18px]">visibility</span>
              {previewMutation.isPending ? "Previewing..." : "Preview"}
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex-[1.4] bg-primary text-on-primary font-label-sm font-bold py-3 rounded uppercase tracking-[0.15em] flex items-center justify-center gap-2 hover:opacity-90 transition-all btn-interactive disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]">
                {mutation.isPending ? "hourglass_top" : "rocket_launch"}
              </span>
              {mutation.isPending ? "Scheduling..." : isPreview ? "Confirm & Submit" : "Submit Job"}
            </button>
          </div>
          <p className="font-label-xs text-[9px] text-on-surface-variant/50 -mt-2 text-center">
            Preview is a dry run — nothing is scheduled or preempted until you Confirm &amp; Submit.
          </p>
        </form>

        <div className="card-surface rounded p-6 flex flex-col gap-4">
          <h2 className="section-title">
            Scheduler Result
          </h2>

          {!result && (
            <div className="flex-1 flex items-center justify-center text-center py-10">
              <p className="font-label-xs text-[10px] text-on-surface-variant/50 uppercase max-w-xs">
                Submit a job to see the AI Scheduler's GPU recommendation and reasoning here.
              </p>
            </div>
          )}

          {result && (
            <div className="flex flex-col gap-4">
              {isPreview && (
                <div
                  className="font-label-xs text-[10px] rounded-lg px-3 py-2 flex items-center gap-2"
                  style={{ background: "rgba(124,92,255,0.1)", border: "1px solid rgba(124,92,255,0.35)", color: "#a794ff" }}
                >
                  <span className="material-symbols-outlined text-[15px]">visibility</span>
                  Preview only — nothing has been scheduled yet. Click "Confirm &amp; Submit" to actually run it.
                </div>
              )}

              {result.preempted_jobs.length > 0 && (
                <div
                  className="font-label-xs text-[10px] rounded-lg px-3 py-2.5 flex flex-col gap-1.5"
                  style={{ background: "rgba(255,107,107,0.08)", border: "1px solid rgba(255,107,107,0.35)", color: "#ff9b9b" }}
                >
                  <span className="flex items-center gap-2 font-bold uppercase tracking-wide">
                    <span className="material-symbols-outlined text-[16px]">bolt</span>
                    Preemption {isPreview ? "would occur" : "occurred"}
                  </span>
                  {result.preempted_jobs.map((p) => (
                    <span key={p.job_id} className="text-on-surface-variant/80 normal-case tracking-normal">
                      #{p.job_id} '{p.job_name}' ({p.previous_priority}) evicted from {p.gpu_name} to make room.
                    </span>
                  ))}
                </div>
              )}

              <div className={`rounded border p-3 ${result.gpu_name ? "winner-glow border-outline-variant" : "border-outline-variant"}`}>
                <JobFlowLine gpuName={result.gpu_name ?? "—"} playKey={flowKey} />
              </div>

              <div className="flex items-center justify-between border-b border-outline-variant pb-3">
                <span className="font-label-xs text-[9px] uppercase text-on-surface-variant">Recommended GPU</span>
                <span className="font-display-lg text-[16px] text-primary">{result.gpu_name ?? "None"}</span>
              </div>

              {result.split_gpu_ids.length > 1 && (
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant mb-1">
                    Data-parallel split across {result.split_gpu_ids.length} GPUs
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.split_gpu_ids.map((id, idx) => (
                      <span key={id} className="font-label-xs text-[9px] border border-outline-variant rounded px-2 py-1">
                        {result.split_gpu_names[idx] ?? `GPU #${id}`}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Confidence</div>
                  <div className="font-display-lg text-[20px] text-on-surface">{result.confidence.toFixed(0)}%</div>
                </div>
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant flex items-center gap-1">
                    <span className="material-symbols-outlined text-[12px] text-primary">model_training</span>
                    ML Confidence
                  </div>
                  <div className="font-display-lg text-[20px] text-primary">
                    {result.ml_confidence_pct != null ? `${result.ml_confidence_pct.toFixed(0)}%` : "—"}
                  </div>
                </div>
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Est. Time</div>
                  <div className="font-display-lg text-[20px] text-on-surface">{result.estimated_time.toFixed(1)}m</div>
                </div>
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Job Type</div>
                  <div className="font-label-sm text-[12px] text-on-surface mt-1.5 flex items-center gap-1">
                    {result.job_type === "mig-slice" && (
                      <span className="material-symbols-outlined text-[13px]" style={{ color: "var(--color-mig)" }}>
                        dashboard_customize
                      </span>
                    )}
                    {result.job_type}
                  </div>
                </div>
              </div>

              {result.job_type === "mig-slice" && (
                <div
                  className="font-label-xs text-[10px] rounded-lg px-3 py-2 flex items-center gap-2"
                  style={{ background: "rgba(155,140,255,0.1)", border: "1px solid rgba(155,140,255,0.3)", color: "var(--color-mig)" }}
                >
                  <span className="material-symbols-outlined text-[15px]">bolt</span>
                  Running as a MIG instance — sharing one physical GPU with other small jobs instead of queuing for a whole card.
                </div>
              )}

              {result.cross_cluster_used && (
                <div className="font-label-xs text-[9px] text-status-warning border border-status-warning/30 bg-status-warning/5 rounded px-2 py-1.5">
                  ⚠ Cross-cluster load balancing used — no eligible GPU in the preferred cluster.
                </div>
              )}

              <div>
                <div className="font-label-xs text-[9px] uppercase text-on-surface-variant mb-1">Explanation</div>
                <p className="font-label-sm text-[12px] text-on-surface-variant leading-relaxed">
                  {result.explanation}
                </p>
              </div>

              {result.agent_trace.length > 0 && <AgentTracePipeline steps={result.agent_trace} />}

              {result.candidates_debug.length > 0 && (
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant mb-2 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[13px] text-primary">account_tree</span>
                    Why this GPU, why not others — decision tree
                  </div>
                  <div className="rounded border border-outline-variant bg-surface-container-lowest p-2">
                    <DecisionTreeDiagram
                      jobName={jobName || "job"}
                      winnerName={result.gpu_name}
                      candidates={result.candidates_debug}
                      whyNotOthers={result.why_not_others}
                    />
                  </div>
                </div>
              )}

              {result.why_not_others.length > 0 && (
                <div>
                  <div className="font-label-xs text-[9px] uppercase text-on-surface-variant mb-2">
                    Why not the others? (full detail)
                  </div>
                  <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                    {result.why_not_others.map((w) => (
                      <li key={w.gpu_id} className="font-label-xs text-[10px] text-on-surface-variant/80 border-l border-outline-variant pl-2">
                        {w.explanation}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <MyJobsPanel />

      <SchedulingOverlay
        open={overlayOpen}
        phase={overlayPhase}
        jobName={jobName}
        result={overlayResult}
        errorMessage={overlayError}
        onClose={closeOverlay}
      />
    </div>
  );
}

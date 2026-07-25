import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, type Job } from "../lib/api";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import { Skeleton, RowSkeleton } from "../components/Skeleton";
import MyJobsPanel from "../components/MyJobsPanel";
import { playSuccessSound, playErrorSound, playClickSound } from "../lib/useSoundEffects";

const PRIORITY_COLOR: Record<string, string> = {
  low: "#8e9192",
  normal: "#c4c7c8",
  high: "#e8b954",
  critical: "#ff6b6b",
};

const PRIORITY_OPTIONS = ["auto", "low", "normal", "high", "critical"];

/** Live progress + countdown for a running/queued job, derived purely from
 * fields already on the Job record (started_at, estimated_time) plus a
 * ticking clock — no extra backend calls needed for a smooth per-second UI. */
function computeJobProgress(job: Job, nowMs: number) {
  if (job.status === "completed") return { pct: 100, remainingLabel: "Done" };
  if (job.status === "failed") return { pct: 100, remainingLabel: "Failed" };
  if (job.status === "cancelled") return { pct: 100, remainingLabel: "Cancelled" };
  if (job.status === "preempted") return { pct: 100, remainingLabel: "Preempted" };
  if (job.status === "queued" || !job.started_at) {
    return { pct: 0, remainingLabel: `queued · ~${job.estimated_time.toFixed(1)}m` };
  }
  const startedMs = new Date(job.started_at).getTime();
  const durationMs = Math.max(job.estimated_time, 0.1) * 60 * 1000;
  const elapsedMs = Math.max(0, nowMs - startedMs);
  const pct = Math.max(1, Math.min(99, (elapsedMs / durationMs) * 100));
  const remainingMs = Math.max(0, durationMs - elapsedMs);
  const remainingSec = Math.round(remainingMs / 1000);
  const remainingLabel =
    remainingSec <= 0
      ? "finishing…"
      : remainingSec >= 60
      ? `${Math.floor(remainingSec / 60)}m ${remainingSec % 60}s left`
      : `${remainingSec}s left`;
  return { pct, remainingLabel };
}

export default function JobQueuePage() {
  const queryClient = useQueryClient();

  const { data: jobsData, isLoading } = useQuery({
    queryKey: ["jobs"],
    queryFn: () => endpoints.jobs(),
    refetchInterval: 2000,
  });
  const { data: gpusData } = useQuery({
    queryKey: ["gpus"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 2000,
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => endpoints.cancelJob(id),
    onSuccess: () => {
      toast.success("Job cancelled — resources released.");
      playClickSound();
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || "Failed to cancel job.");
      playErrorSound();
    },
  });

  const priorityMutation = useMutation({
    mutationFn: ({ id, priority }: { id: number; priority: string }) =>
      endpoints.updateJobPriority(id, priority),
    onSuccess: (res) => {
      const job = res.data;
      toast.success(
        job.priority_is_auto
          ? `Auto-priority re-evaluated → ${job.priority}`
          : `Priority set to ${job.priority}`
      );
      playSuccessSound();
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || "Failed to update priority.");
      playErrorSound();
    },
  });

  // Ticking clock so progress bars / ETA countdowns move smoothly between
  // the 2s data polls instead of jumping.
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const reorderMutation = useMutation({
    mutationFn: (order: { job_id: number; rank: number }[]) => endpoints.reorderJobs(order),
    onSuccess: () => {
      toast.success("Queue order updated — countdown will reflect the new order shortly.");
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || "Failed to reorder queue."),
  });

  const jobs = jobsData?.data ?? [];
  const gpus = gpusData?.data ?? [];

  // Local optimistic ordering for the drag-and-drop "Queued Jobs" list so
  // dragging feels instant instead of waiting on the next 2s poll.
  const [localQueueOrder, setLocalQueueOrder] = useState<number[] | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);

  const queuedJobsSorted = [...jobs]
    .filter((j) => j.status === "queued")
    .sort((a, b) => {
      const ra = a.queue_rank ?? 1_000_000;
      const rb = b.queue_rank ?? 1_000_000;
      if (ra !== rb) return ra - rb;
      return new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime();
    });
  const queuedJobs = localQueueOrder
    ? ([
        ...localQueueOrder.map((id) => queuedJobsSorted.find((j) => j.id === id)).filter(Boolean),
        ...queuedJobsSorted.filter((j) => !localQueueOrder.includes(j.id)),
      ] as Job[])
    : queuedJobsSorted;

  const commitReorder = (newOrderIds: number[]) => {
    setLocalQueueOrder(newOrderIds);
    reorderMutation.mutate(newOrderIds.map((id, idx) => ({ job_id: id, rank: idx })));
  };

  const handleDrop = (targetId: number) => {
    if (dragId === null || dragId === targetId) return;
    const ids = queuedJobs.map((j) => j.id);
    const fromIdx = ids.indexOf(dragId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...ids];
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, dragId);
    commitReorder(next);
    setDragId(null);
  };

  const byGpu = new Map<number, Job[]>();
  jobs.forEach((j) => {
    const ids = j.assigned_gpus
      ? j.assigned_gpus.split(",").map((x) => Number(x)).filter(Boolean)
      : j.assigned_gpu
      ? [j.assigned_gpu]
      : [];
    ids.forEach((id) => {
      if (!byGpu.has(id)) byGpu.set(id, []);
      byGpu.get(id)!.push(j);
    });
  });

  const now = Date.now();
  const windowMs = 30 * 60 * 1000; // 30-minute visible window

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="page-title">Job Priority Queue</h1>
        <p className="page-subtitle">
          Visual timeline of which jobs are running or waiting on each GPU.
        </p>
      </div>

      <MyJobsPanel />

      <div className="flex items-center gap-4 flex-wrap">
        {Object.entries(PRIORITY_COLOR).map(([p, c]) => (
          <div key={p} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: c }} />
            <span className="font-label-xs text-[9px] uppercase text-on-surface-variant">{p}</span>
          </div>
        ))}
      </div>

      {queuedJobs.length > 0 && (
        <div className="card-surface rounded p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="section-title flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-primary">drag_indicator</span>
              Queued Jobs — drag to reorder
            </h2>
            <span className="font-label-xs text-[9px] text-on-surface-variant/50 uppercase">
              Top of list is promoted to running soonest
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            {queuedJobs.map((job, idx) => (
              <div
                key={job.id}
                draggable
                onDragStart={() => setDragId(job.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(job.id)}
                onDragEnd={() => setDragId(null)}
                className={`flex items-center gap-3 rounded-lg border px-3 py-2 cursor-grab active:cursor-grabbing transition-all ${
                  dragId === job.id ? "opacity-40" : "hover:border-outline"
                } border-outline-variant bg-surface-container-lowest`}
              >
                <span className="material-symbols-outlined text-[16px] text-on-surface-variant/40">drag_indicator</span>
                <span className="font-label-xs text-[9px] text-on-surface-variant/50 w-5 text-center tabular-nums">
                  {idx + 1}
                </span>
                <span className="font-label-sm text-[12px] text-on-surface flex-1 truncate">{job.job_name}</span>
                {job.depends_on_job_id != null && (
                  <span
                    className="font-label-xs text-[8px] uppercase px-1.5 py-0.5 rounded-full border border-outline-variant text-on-surface-variant/70 flex items-center gap-1"
                    title={`Waits for job #${job.depends_on_job_id} to complete`}
                  >
                    <span className="material-symbols-outlined text-[10px]">link</span>
                    waits for #{job.depends_on_job_id}
                  </span>
                )}
                <span
                  className="font-label-xs text-[8px] uppercase px-1.5 py-0.5 rounded-full"
                  style={{ color: PRIORITY_COLOR[job.priority] ?? "#c4c7c8", border: `1px solid ${PRIORITY_COLOR[job.priority] ?? "#c4c7c8"}55` }}
                >
                  {job.priority}
                </span>
                <span className="font-label-xs text-[9px] text-on-surface-variant/60 tabular-nums w-16 text-right">
                  {job.required_memory}GB
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {isLoading && (
        <div className="card-surface rounded p-5 flex flex-col gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="w-40 h-8 shrink-0" />
              <Skeleton className="flex-1 h-8" />
            </div>
          ))}
        </div>
      )}

      <div className="card-surface rounded p-5 flex flex-col gap-4">
        {!isLoading &&
          gpus.map((gpu) => {
            const gpuJobs = (byGpu.get(gpu.id) ?? []).slice(0, 12);
            return (
              <div key={gpu.id} className="flex items-center gap-4 border-b border-outline-variant/50 pb-3 last:border-0">
                <div className="w-40 shrink-0 flex flex-col gap-0.5">
                  <span className="font-label-sm text-[11px] text-on-surface truncate">{gpu.name}</span>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={gpu.status} />
                    <span className="font-label-xs text-[8px] text-on-surface-variant/50 uppercase">
                      {gpu.queue_length} queued
                    </span>
                  </div>
                </div>
                <div className="flex-1 relative h-8 bg-surface-container-lowest rounded overflow-hidden border border-outline-variant/50">
                  {gpuJobs.length === 0 && (
                    <span className="absolute inset-0 flex items-center pl-3 font-label-xs text-[9px] text-on-surface-variant/40 uppercase">
                      idle
                    </span>
                  )}
                  {gpuJobs.map((job) => {
                    const start = new Date(job.submitted_at).getTime();
                    const durationMs = Math.max(job.estimated_time, 1) * 60 * 1000;
                    const leftPct = Math.max(0, Math.min(100, ((start - (now - windowMs)) / windowMs) * 100));
                    const widthPct = Math.max(3, Math.min(100 - leftPct, (durationMs / windowMs) * 100));
                    const color = PRIORITY_COLOR[job.priority] ?? "#c4c7c8";
                    const isQueued = job.status === "queued";
                    return (
                      <div
                        key={job.id}
                        title={`${job.job_name} — ${job.priority} — ${job.status} — ETA ${job.estimated_time.toFixed(1)}m`}
                        className={`absolute top-1 bottom-1 rounded flex items-center px-1.5 overflow-hidden ${isQueued ? "opacity-60" : ""}`}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: `${color}33`,
                          borderLeft: `2px solid ${color}`,
                          backgroundImage: isQueued
                            ? `repeating-linear-gradient(135deg, ${color}22, ${color}22 4px, transparent 4px, transparent 8px)`
                            : undefined,
                        }}
                      >
                        <span className="font-label-xs text-[8px] truncate" style={{ color }}>
                          {isQueued ? "⏳ " : ""}
                          {job.job_name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        {!isLoading && gpus.length === 0 && <EmptyState title="No GPUs in the cluster yet" hint="Add a node from the GPU Fleet page" compact />}
      </div>

      <div
        className="rounded-2xl p-5"
        style={{
          background: "linear-gradient(160deg, rgba(255,255,255,0.03), rgba(124,107,255,0.03))",
          border: "1px solid var(--color-outline-variant)",
          backdropFilter: "blur(10px)",
        }}
      >
        <h2 className="section-title mb-3 flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px]" style={{ color: "#7c9bff" }}>
            table_rows
          </span>
          All Jobs
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="font-label-xs text-[9px] uppercase text-on-surface-variant/60 border-b border-outline-variant">
                <th className="pb-2 pr-3">Job</th>
                <th className="pb-2 pr-3">Type</th>
                <th className="pb-2 pr-3">Priority</th>
                <th className="pb-2 pr-3">GPU(s)</th>
                <th className="pb-2 pr-3">Status</th>
                <th className="pb-2 pr-3">ML Predicted</th>
                <th className="pb-2 pr-3 min-w-[140px]">Progress / ETA</th>
                <th className="pb-2"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading &&
                Array.from({ length: 4 }).map((_, i) => <RowSkeleton key={i} cols={8} />)}
              {!isLoading &&
                jobs.map((job) => {
                  const cancellable = job.status === "queued" || job.status === "running";
                  const priorityEditable = job.status === "queued" || job.status === "running";
                  const { pct, remainingLabel } = computeJobProgress(job, nowTick);
                  const priorityColor = PRIORITY_COLOR[job.priority] ?? "#c4c7c8";
                  return (
                    <tr key={job.id} className="font-label-xs text-[10px] border-b border-outline-variant/30">
                      <td className="py-2 pr-3 text-on-surface">
                        {job.job_name}
                        {job.depends_on_job_id != null && (
                          <span
                            className="ml-1.5 inline-flex items-center gap-0.5 text-on-surface-variant/50"
                            title={`Waits for job #${job.depends_on_job_id} to complete first`}
                          >
                            <span className="material-symbols-outlined text-[11px] align-middle">link</span>
                          </span>
                        )}
                        {job.preempted_by_job_id != null && (
                          <span
                            className="ml-1.5 inline-flex items-center gap-0.5 text-[8px] uppercase px-1 py-0.5 rounded-full"
                            style={{ background: "rgba(255,107,107,0.12)", color: "#ff9b9b", border: "1px solid rgba(255,107,107,0.3)" }}
                            title={`Preempted by job #${job.preempted_by_job_id}`}
                          >
                            preempted
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-on-surface-variant">
                        {job.job_type}
                        {job.mig_slices > 0 && (
                          <span
                            className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full font-label-xs text-[8px] uppercase tracking-wide"
                            style={{ background: "rgba(155,140,255,0.15)", color: "var(--color-mig)", border: "1px solid rgba(155,140,255,0.3)" }}
                            title="Running on a MIG (Multi-Instance GPU) slice, sharing one physical GPU"
                          >
                            <span className="material-symbols-outlined text-[10px]">grid_view</span>
                            MIG
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {priorityEditable ? (
                          <select
                            value={job.priority}
                            disabled={priorityMutation.isPending}
                            onChange={(e) => priorityMutation.mutate({ id: job.id, priority: e.target.value })}
                            title={job.priority_reason ?? undefined}
                            className="bg-transparent border border-outline-variant/60 rounded px-1.5 py-1 font-label-xs text-[9px] uppercase outline-none cursor-pointer hover:border-outline transition-colors"
                            style={{ color: priorityColor }}
                          >
                            {PRIORITY_OPTIONS.map((p) => (
                              <option key={p} value={p} style={{ color: "#111" }}>
                                {p === "auto" ? (job.priority_is_auto ? `auto (${job.priority})` : "auto") : p}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span style={{ color: priorityColor }}>{job.priority}</span>
                        )}
                        {job.priority_is_auto && priorityEditable && (
                          <span
                            className="ml-1 material-symbols-outlined text-[11px] align-middle text-on-surface-variant/50"
                            title={job.priority_reason ?? "Set automatically by the Auto-Priority Agent"}
                          >
                            auto_awesome
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-on-surface-variant">{job.assigned_gpus || job.assigned_gpu}</td>
                      <td className="py-2 pr-3" title={job.status === "failed" ? job.failure_note ?? undefined : undefined}>
                        <StatusBadge status={job.status} />
                      </td>
                      <td
                        className={`py-2 pr-3 tabular-nums ${
                          job.predicted_success_pct >= 80
                            ? "text-status-healthy"
                            : job.predicted_success_pct >= 50
                            ? "text-status-warning"
                            : "text-status-critical"
                        }`}
                      >
                        {job.predicted_success_pct.toFixed(0)}%
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex flex-col gap-1 min-w-[120px]">
                          <div className="h-1.5 rounded-full bg-black/20 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-700"
                              style={{
                                width: `${pct}%`,
                                background:
                                  job.status === "completed"
                                    ? "#3ddc84"
                                    : job.status === "failed"
                                    ? "#ff5b7f"
                                    : job.status === "cancelled"
                                    ? "#8e9192"
                                    : job.status === "preempted"
                                    ? "var(--color-preempted)"
                                    : "var(--color-running-accent)",
                              }}
                            />
                          </div>
                          <span className="font-label-xs text-[8px] uppercase text-on-surface-variant/60 tabular-nums">
                            {job.status === "running" ? `${pct.toFixed(0)}% · ${remainingLabel}` : remainingLabel}
                          </span>
                        </div>
                      </td>
                      <td className="py-2">
                        {cancellable && (
                          <button
                            onClick={() => cancelMutation.mutate(job.id)}
                            disabled={cancelMutation.isPending}
                            title="Cancel job"
                            className="flex items-center gap-1 text-on-surface-variant hover:text-status-critical transition-colors disabled:opacity-40 btn-interactive"
                          >
                            <span className="material-symbols-outlined text-[14px]">cancel</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {!isLoading && jobs.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-2">
                    <EmptyState title="No jobs submitted yet" hint="Submit one from the Scheduler page" compact />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

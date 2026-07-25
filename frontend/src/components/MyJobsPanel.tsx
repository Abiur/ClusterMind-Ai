import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints } from "../lib/api";
import { useMyJobIds } from "../lib/useMyJobs";
import { playJobCompleteSound, playJobFailedSound } from "../lib/useSoundEffects";
import { getNotificationsEnabled } from "../lib/useNotificationSettings";

const STATUS_THEME: Record<string, { color: string; glow: string; icon: string }> = {
  queued: { color: "#ffb648", glow: "rgba(255,182,72,0.25)", icon: "hourglass_top" },
  running: { color: "#27d0ff", glow: "rgba(39,208,255,0.25)", icon: "bolt" },
  completed: { color: "#3ddc84", glow: "rgba(61,220,132,0.25)", icon: "check_circle" },
  failed: { color: "#ff5b7f", glow: "rgba(255,91,127,0.25)", icon: "error" },
  cancelled: { color: "#8e9192", glow: "rgba(142,145,146,0.2)", icon: "block" },
};

function progressPct(job: { status: string; started_at: string | null; estimated_time: number }) {
  if (job.status === "completed") return 100;
  if (job.status === "failed" || job.status === "cancelled") return 100;
  // Bug fix: a queued job has no started_at yet, so its progress must stay
  // at 0 instead of climbing based on how long it's been sitting in the
  // queue (previously this used submitted_at, which made queued jobs look
  // like they were silently making progress before they'd even started).
  if (job.status === "queued" || !job.started_at) return 0;
  const startedMs = new Date(job.started_at).getTime();
  const durationMs = Math.max(job.estimated_time, 0.5) * 60 * 1000;
  const elapsed = Date.now() - startedMs;
  return Math.max(2, Math.min(98, (elapsed / durationMs) * 100));
}

export default function MyJobsPanel({ compact = false }: { compact?: boolean }) {
  const { jobIds, untrack, clear } = useMyJobIds();

  const { data } = useQuery({
    queryKey: ["jobs"],
    queryFn: () => endpoints.jobs(),
    refetchInterval: 2000,
  });

  const allJobs = data?.data ?? [];
  const myJobs = jobIds
    .map((id) => allJobs.find((j) => j.id === id))
    .filter((j): j is NonNullable<typeof j> => !!j);

  const prevStatus = useRef<Map<number, string>>(new Map());
  const initialized = useRef(false);

  useEffect(() => {
    if (myJobs.length === 0) return;

    if (!initialized.current) {
      // Don't fire sounds/toasts for jobs that were already done before this
      // panel mounted — only on live transitions from here on.
      myJobs.forEach((j) => prevStatus.current.set(j.id, j.status));
      initialized.current = true;
      return;
    }

    myJobs.forEach((job) => {
      const prev = prevStatus.current.get(job.id);
      if (prev !== job.status) {
        if (job.status === "completed" && prev !== "completed") {
          playJobCompleteSound();
          if (getNotificationsEnabled()) {
            toast.success(`✅ ${job.job_name} completed`, {
              description: "Job finished successfully.",
              duration: 5000,
            });
          }
        } else if (job.status === "failed" && prev !== "failed") {
          playJobFailedSound();
          if (getNotificationsEnabled()) {
            toast.error(`❌ ${job.job_name} failed`, {
              description: job.failure_note || "The job stopped unexpectedly.",
              duration: 7000,
            });
          }
        }
        prevStatus.current.set(job.id, job.status);
      }
    });
  }, [myJobs]);

  if (jobIds.length === 0) return null;

  return (
    <div
      className="rounded-2xl p-4 flex flex-col gap-3"
      style={{
        background: "linear-gradient(135deg, rgba(39,208,255,0.07), rgba(124,107,255,0.05))",
        border: "1px solid rgba(124,107,255,0.18)",
        backdropFilter: "blur(14px)",
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-label-sm text-[11px] uppercase tracking-wider flex items-center gap-1.5" style={{ color: "#7c9bff" }}>
          <span className="material-symbols-outlined text-[16px]">list_alt</span>
          My Submitted Jobs
        </h3>
        {!compact && myJobs.length > 0 && (
          <button
            onClick={clear}
            className="font-label-xs text-[9px] uppercase text-on-surface-variant/50 hover:text-on-surface-variant transition-colors"
          >
            Clear all
          </button>
        )}
      </div>

      <div className={`flex flex-col gap-2 ${compact ? "max-h-56" : "max-h-72"} overflow-y-auto pr-1`}>
        {myJobs.length === 0 && (
          <p className="font-label-xs text-[10px] text-on-surface-variant/50">Fetching your job status…</p>
        )}
        {myJobs.map((job) => {
          const theme = STATUS_THEME[job.status] ?? STATUS_THEME.queued;
          const pct = progressPct(job);
          return (
            <div
              key={job.id}
              className="rounded-lg px-3 py-2.5 flex flex-col gap-1.5"
              style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${theme.color}33` }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-label-sm text-[11px] text-on-surface truncate flex items-center gap-1.5"
                  title={job.status === "failed" ? job.failure_note || undefined : undefined}
                >
                  <span className="material-symbols-outlined text-[13px]" style={{ color: theme.color }}>
                    {theme.icon}
                  </span>
                  {job.job_name}
                </span>
                <button
                  onClick={() => untrack(job.id)}
                  title="Stop tracking"
                  className="text-on-surface-variant/40 hover:text-on-surface-variant transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[13px]">close</span>
                </button>
              </div>
              <div className="h-1.5 rounded-full bg-black/20 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, background: theme.color, boxShadow: `0 0 8px ${theme.glow}` }}
                />
              </div>
              <div className="flex items-center justify-between font-label-xs text-[9px] uppercase text-on-surface-variant/60">
                <span style={{ color: theme.color }}>{job.status}</span>
                <span>{job.status === "queued" || job.status === "running" ? `~${job.estimated_time.toFixed(1)}m` : ""}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { endpoints, type TeamUsage, type DecisionLog } from "../lib/api";
import EmptyState from "../components/EmptyState";
import GaugeBar from "../components/GaugeBar";
import { StatCardSkeleton } from "../components/Skeleton";

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso.endsWith("Z") ? iso : iso + "Z").getTime();
  const s = Math.max(0, Math.floor(diffMs / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

export default function TeamsPage() {
  const [usage, setUsage] = useState<TeamUsage[] | null>(null);
  const [name, setName] = useState("");
  const [quota, setQuota] = useState(2);
  const [priority, setPriority] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fairshareLogs, setFairshareLogs] = useState<DecisionLog[] | null>(null);

  const load = async () => {
    const { data } = await endpoints.teamsUsage();
    setUsage(data);
  };

  const loadFairshareLogs = async () => {
    const { data } = await endpoints.logs({ decision_type: "fairshare" });
    setFairshareLogs(data.slice(0, 12));
  };

  useEffect(() => {
    load();
    loadFairshareLogs();
    const t = setInterval(load, 4000);
    const t2 = setInterval(loadFairshareLogs, 5000);
    return () => {
      clearInterval(t);
      clearInterval(t2);
    };
  }, []);

  const handleCreate = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await endpoints.createTeam({ name: name.trim(), gpu_quota: quota, priority_weight: priority });
      setName("");
      setQuota(2);
      setPriority(1);
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Could not create team.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="route-fade space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="page-title accent-text">Fair-Share Agent</h1>
          <p className="page-subtitle">
            Quota-aware GPU allocation across teams, with every decision narrated in plain language
            instead of a raw utilization graph.
          </p>
        </div>
      </div>

      {/* Create team */}
      <div className="card-surface rounded p-5">
        <h2 className="section-title mb-4">New Team / Project</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label-xs text-[9px] uppercase text-on-surface-variant">Team name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Vision-Team"
              className="bg-surface-container-high border border-outline-variant rounded px-3 py-2 text-[13px] focus:outline-none focus:border-outline focus:ring-1 focus:ring-[var(--color-accent)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label-xs text-[9px] uppercase text-on-surface-variant">GPU quota (deserved)</span>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={quota}
              onChange={(e) => setQuota(Number(e.target.value))}
              className="bg-surface-container-high border border-outline-variant rounded px-3 py-2 text-[13px] focus:outline-none focus:border-outline"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label-xs text-[9px] uppercase text-on-surface-variant">Priority weight</span>
            <input
              type="number"
              min={0.1}
              step={0.1}
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value))}
              className="bg-surface-container-high border border-outline-variant rounded px-3 py-2 text-[13px] focus:outline-none focus:border-outline"
            />
          </label>
          <button
            onClick={handleCreate}
            disabled={submitting || !name.trim()}
            className="btn-interactive accent-btn rounded px-4 py-2 text-[12px] font-label-sm uppercase tracking-wider disabled:opacity-40"
          >
            {submitting ? "Creating…" : "Create Team"}
          </button>
        </div>
        {error && <p className="text-status-critical text-[11px] mt-3">{error}</p>}
      </div>

      {/* Team usage cards */}
      {usage === null ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>
      ) : usage.length === 0 ? (
        <EmptyState title="No teams yet" hint="Create one above to start enforcing fair-share quotas" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {usage.map((u) => {
            const over = u.quota_utilization_pct > 100;
            return (
              <div
                key={u.team.id}
                className={`card-surface rounded p-5 flex flex-col gap-4 ${over ? "accent-warning" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-display-lg text-[16px] text-primary">{u.team.name}</p>
                    <p className="font-label-xs text-[9px] uppercase text-on-surface-variant/60">
                      priority ×{u.team.priority_weight.toFixed(1)}
                    </p>
                  </div>
                  <span className="material-symbols-outlined text-[20px] accent-icon">groups</span>
                </div>

                <GaugeBar
                  label="Quota utilization"
                  value={u.quota_utilization_pct}
                  max={100}
                  danger={100}
                />

                <div className="flex items-center justify-between">
                  <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant/70 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[13px]" style={{ color: "#a794ff" }}>
                      spa
                    </span>
                    Fairness karma
                  </span>
                  <span
                    className="font-label-xs text-[10px] tabular-nums"
                    style={{ color: u.karma_balance < u.karma_max * 0.3 ? "#ff9b6b" : "#a794ff" }}
                  >
                    {u.karma_balance.toFixed(1)}/{u.karma_max.toFixed(0)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden -mt-2">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, (u.karma_balance / u.karma_max) * 100)}%`,
                      background:
                        u.karma_balance < u.karma_max * 0.3
                          ? "linear-gradient(90deg, #ff9b6b, #ff5b7f)"
                          : "linear-gradient(90deg, #7c5cff, #a794ff)",
                    }}
                  />
                </div>

                {u.karma_balance < 1.0 && (
                  <div
                    className="flex items-start gap-2 rounded px-2.5 py-2 -mt-1"
                    style={{ background: "rgba(255,91,127,0.08)", border: "1px solid rgba(255,91,127,0.25)" }}
                  >
                    <span className="material-symbols-outlined text-[14px] mt-0.5 shrink-0" style={{ color: "#ff9b6b" }}>
                      info
                    </span>
                    <p className="font-label-xs text-[9px] text-on-surface-variant/80 leading-relaxed">
                      This is expected, not a bug — <b>{u.team.name}</b> has borrowed over quota repeatedly and its
                      fairness karma is nearly spent. New over-quota jobs will queue (even if the cluster is idle)
                      until karma regenerates. Jobs within its {u.team.gpu_quota.toFixed(1)} GPU-equiv quota still run
                      immediately.
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between font-label-xs text-[10px] text-on-surface-variant">
                  <span>
                    {u.active_gpu_equiv.toFixed(2)} / {u.team.gpu_quota.toFixed(2)} GPU-equiv
                  </span>
                  <span>{u.active_jobs} active jobs</span>
                </div>

                {u.borrowed_jobs_today > 0 && (
                  <div className="flex items-center gap-1.5 text-[10px] font-label-xs uppercase tracking-wider text-status-warning">
                    <span className="material-symbols-outlined text-[14px]">swap_horiz</span>
                    {u.borrowed_jobs_today} job(s) borrowed idle capacity over quota
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Recent fair-share decisions — live feed straight from the DecisionLog */}
      <div className="card-surface rounded p-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="material-symbols-outlined text-[18px]" style={{ color: "#a794ff" }}>
            history
          </span>
          <h2 className="section-title !mb-0">Recent fair-share decisions</h2>
        </div>
        {fairshareLogs === null ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-10 rounded bg-surface-container-high animate-pulse" />
            ))}
          </div>
        ) : fairshareLogs.length === 0 ? (
          <EmptyState
            title="No fair-share decisions yet"
            hint="Submit a job under a team on the Scheduler page to see the agent's reasoning appear here."
          />
        ) : (
          <div className="flex flex-col gap-1.5 max-h-[280px] overflow-y-auto pr-1">
            {fairshareLogs.map((log) => {
              const held = log.decision.toLowerCase().startsWith("held");
              return (
                <div
                  key={log.id}
                  className="flex items-start gap-2.5 px-3 py-2.5 rounded border border-outline-variant"
                  style={{ background: held ? "rgba(255,107,107,0.06)" : "rgba(255,255,255,0.02)" }}
                >
                  <span
                    className="material-symbols-outlined text-[15px] mt-0.5 shrink-0"
                    style={{ color: held ? "#ff9b6b" : "#3ddc84" }}
                  >
                    {held ? "hourglass_top" : "check_circle"}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-label-xs text-[11px] text-on-surface">{log.decision}</p>
                    <p className="font-label-xs text-[10px] text-on-surface-variant/60 mt-0.5 leading-relaxed">
                      {log.explanation}
                    </p>
                    <p className="font-label-xs text-[9px] text-on-surface-variant/40 mt-1">
                      {timeAgo(log.created_at)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card-surface rounded p-5">
        <h2 className="section-title mb-3">How the Fair-Share Agent works</h2>
        <p className="font-body-md text-[13px] text-on-surface-variant leading-relaxed mb-4">
          Every time a job is submitted under a team, the agent checks that team's live GPU usage
          against its deserved quota before letting the job through — and it always explains its
          reasoning in plain English instead of leaving you to read a bar chart.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] accent-icon">check_circle</span>
              <span className="font-label-sm text-[12px] text-on-surface">1. Within quota</span>
            </div>
            <p className="font-label-xs text-[11px] text-on-surface-variant/70 leading-relaxed">
              If a team's active GPU-equivalents (plus the new job) stay under its assigned quota,
              the job is scheduled immediately — no waiting required.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-status-warning">swap_horiz</span>
              <span className="font-label-sm text-[12px] text-on-surface">2. Borrowing idle capacity</span>
            </div>
            <p className="font-label-xs text-[11px] text-on-surface-variant/70 leading-relaxed">
              Over quota, but the cluster has spare idle GPUs? The job still runs, borrowing that
              capacity — it's simply the first to be reclaimed if another team needs its share back.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]" style={{ color: "#a794ff" }}>
                spa
              </span>
              <span className="font-label-sm text-[12px] text-on-surface">3. Fairness karma ledger</span>
            </div>
            <p className="font-label-xs text-[11px] text-on-surface-variant/70 leading-relaxed">
              Unlike a memoryless quota/borrow model, every borrow spends "karma" that regenerates
              slowly over time. A team that borrows repeatedly can run its karma dry — so it queues
              even when the cluster is idle, instead of always winning the race for the next free GPU.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant">hourglass_top</span>
              <span className="font-label-sm text-[12px] text-on-surface">4. Queuing to protect others</span>
            </div>
            <p className="font-label-xs text-[11px] text-on-surface-variant/70 leading-relaxed">
              Over quota with no idle capacity (or no karma) to spare, the job queues instead of
              starving another team's deserved share — priority weight then decides who goes next.
            </p>
          </div>
        </div>
        <p className="font-label-xs text-[10px] text-on-surface-variant/50 mt-4 pt-3 border-t border-outline-variant">
          Submit a job under a team on the Scheduler page and read the "fairshare_note" it returns to
          see this reasoning applied to your own workload.
        </p>
      </div>
    </div>
  );
}

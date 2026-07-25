import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints } from "../lib/api";
import StatCard from "../components/StatCard";
import StatusBadge from "../components/StatusBadge";
import GaugeBar from "../components/GaugeBar";
import GradientAreaChart from "../components/GradientAreaChart";
import GpuHeatmap from "../components/GpuHeatmap";
import ServerRackIllustration from "../components/ServerRackIllustration";
import IsometricClusterHero from "../components/IsometricClusterHero";
import { StatCardSkeleton, ChartSkeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";

const SCENARIOS: { key: "overheat" | "overload" | "reset"; label: string; icon: string }[] = [
  { key: "overheat", label: "Force Overheat", icon: "local_fire_department" },
  { key: "overload", label: "Force Overload", icon: "speed" },
  { key: "reset", label: "Reset to Normal", icon: "restart_alt" },
];

export default function Dashboard() {
  const [whatifGpuId, setWhatifGpuId] = useState<number | null>(null);
  const [expandedDecisionId, setExpandedDecisionId] = useState<number | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => endpoints.dashboard(),
    refetchInterval: 2000,
  });

  const { data: historyData } = useQuery({
    queryKey: ["history-all"],
    queryFn: () => endpoints.history(undefined, 40),
    refetchInterval: 2000,
  });

  const { data: clustersData } = useQuery({
    queryKey: ["clusters"],
    queryFn: () => endpoints.clusters(),
    refetchInterval: 3000,
  });

  const { data: confidenceData, isLoading: confidenceLoading } = useQuery({
    queryKey: ["decision-confidence"],
    queryFn: () => endpoints.decisionConfidence(),
    refetchInterval: 4000,
  });

  const { data: agreementData, isLoading: agreementLoading } = useQuery({
    queryKey: ["agreement-rate"],
    queryFn: () => endpoints.agreementRate(),
    refetchInterval: 4000,
  });

  const whatifMutation = useMutation({
    mutationFn: (vars: { id: number; scenario: "overheat" | "overload" | "reset" }) =>
      endpoints.whatif(vars.id, vars.scenario),
    onSuccess: (res) => {
      const r = res.data;
      if (r.status_after === "critical") {
        toast.error(`⚡ What-if triggered: ${r.gpu.name} is now CRITICAL`, { description: r.agent_reaction, duration: 6000 });
      } else {
        toast.success(`⚡ What-if triggered: ${r.gpu.name} is now ${r.status_after.toUpperCase()}`, {
          description: r.agent_reaction,
          duration: 5000,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
      queryClient.invalidateQueries({ queryKey: ["gpu-alerts"] });
      setWhatifGpuId(null);
    },
    onError: () => toast.error("What-if simulation failed."),
  });

  const dashboard = data?.data;
  const stats = dashboard?.stats;
  const clusters = clustersData?.data ?? [];
  const confidence = confidenceData?.data;
  const agreement = agreementData?.data;

  const historyPoints = historyData?.data ?? [];
  const grouped = new Map<string, { temp: number[]; usage: number[] }>();
  historyPoints.forEach((p) => {
    const key = new Date(p.created_at).toLocaleTimeString();
    if (!grouped.has(key)) grouped.set(key, { temp: [], usage: [] });
    grouped.get(key)!.temp.push(p.temperature);
    grouped.get(key)!.usage.push(p.usage);
  });
  const labels = Array.from(grouped.keys()).slice(-20);
  const tempSeries = labels.map((k) => {
    const v = grouped.get(k)!.temp;
    return { label: k, value: v.reduce((a, b) => a + b, 0) / v.length };
  });
  const usageSeries = labels.map((k) => {
    const v = grouped.get(k)!.usage;
    return { label: k, value: v.reduce((a, b) => a + b, 0) / v.length };
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Predict. Decide. Optimize. Explain. — live multi-cluster overview.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-label-xs text-[9px] uppercase text-on-surface-variant/60 tracking-widest flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3ddc84] animate-pulse" />
            {isLoading ? "Syncing..." : "Live — real-time WebSocket push"}
          </span>
          <a
            href={endpoints.exportPdfUrl()}
            target="_blank"
            rel="noreferrer"
            onClick={() => toast.success("PDF report export started.")}
            className="flex items-center gap-1.5 border border-outline-variant hover:border-outline rounded px-3 py-1.5 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">picture_as_pdf</span>
            Export Report
          </a>
        </div>
      </div>

      <div className="card-surface rounded p-5 flex items-center justify-between gap-6 overflow-hidden relative">
        <div className="flex flex-col gap-2 z-10">
          <span className="font-label-xs text-[9px] uppercase tracking-widest text-on-surface-variant">
            ClusterMind AI Engine
          </span>
          <h2 className="font-display-lg text-[20px] text-primary leading-tight max-w-md">
            Hybrid rule + ML agents keeping {stats?.total_gpus ?? "—"} GPUs healthy across {clusters.length || 1}{" "}
            cluster{clusters.length === 1 ? "" : "s"}.
          </h2>
        </div>
        {dashboard && dashboard.gpus.length > 0 ? (
          <IsometricClusterHero gpus={dashboard.gpus} className="hidden sm:block w-[360px] h-[220px] shrink-0" />
        ) : (
          <ServerRackIllustration className="hidden sm:block w-[280px] h-[190px] shrink-0 opacity-90" />
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {isLoading ? (
          Array.from({ length: 9 }).map((_, i) => <StatCardSkeleton key={i} />)
        ) : (
          <>
            <StatCard label="Total GPUs" value={stats?.total_gpus ?? 0} icon="memory" accent="brand" />
            <StatCard label="Healthy" value={stats?.healthy_gpus ?? 0} icon="check_circle" accent="healthy" />
            <StatCard label="Warning" value={stats?.warning_gpus ?? 0} icon="warning" accent="warning" />
            <StatCard label="Critical" value={stats?.critical_gpus ?? 0} icon="error" accent="critical" />
            <StatCard label="Active Jobs" value={stats?.active_jobs ?? 0} icon="bolt" />
            <StatCard label="Idle GPUs" value={stats?.idle_gpus ?? 0} icon="pause_circle" />
            <StatCard
              label="Money Saved Today"
              value={stats?.money_saved_today ?? 0}
              icon="savings"
              prefix="৳"
              decimals={0}
              hint={
                stats && stats.gpus_shutdown_recommended_today > 0
                  ? `by idling ${stats.gpus_shutdown_recommended_today} GPU${stats.gpus_shutdown_recommended_today === 1 ? "" : "s"}`
                  : undefined
              }
            />
            <StatCard label="Avg Temperature" value={stats?.average_temperature ?? 0} icon="thermostat" suffix="°C" />
            <StatCard
              label="Prediction Accuracy"
              value={stats?.prediction_accuracy_pct ?? 0}
              icon="model_training"
              suffix="%"
              decimals={1}
              accent={
                stats?.prediction_accuracy_pct != null && stats.prediction_accuracy_pct >= 80
                  ? "healthy"
                  : stats?.prediction_accuracy_pct != null && stats.prediction_accuracy_pct >= 60
                  ? "warning"
                  : "default"
              }
              hint={
                stats && stats.evaluated_job_count > 0
                  ? `${stats.evaluated_job_count} jobs evaluated — ML claim proof`
                  : "No finished jobs yet"
              }
            />
          </>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card-surface rounded p-5">
          <h2 className="section-title mb-4">Decision Confidence Overview</h2>
          <div className="grid grid-cols-3 gap-3">
            {confidenceLoading ? (
              <>
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
              </>
            ) : (
              <>
                <StatCard
                  label="Average Confidence"
                  value={confidence?.average_confidence ?? 0}
                  icon="insights"
                  suffix="%"
                  decimals={1}
                  accent="brand"
                />
                <StatCard
                  label="Auto Executed"
                  value={confidence?.auto_executed_count ?? 0}
                  icon="bolt"
                  accent="healthy"
                />
                <StatCard
                  label="Pending Approvals"
                  value={confidence?.pending_approvals ?? 0}
                  icon="pending_actions"
                  accent="warning"
                />
              </>
            )}
          </div>
        </div>

        <div className="card-surface rounded p-5">
          <h2 className="section-title mb-4">AI-Human Agreement Rate</h2>
          <div className="grid grid-cols-3 gap-3">
            {agreementLoading ? (
              <>
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
              </>
            ) : (
              <>
                <StatCard
                  label="Agreement Rate"
                  value={`${(agreement?.agreement_rate ?? 0).toFixed(1)}%`}
                  icon="handshake"
                  accent="brand"
                />
                <StatCard
                  label="Accepted"
                  value={agreement?.accepted ?? 0}
                  icon="thumb_up"
                  accent="healthy"
                />
                <StatCard
                  label="Rejected"
                  value={agreement?.rejected ?? 0}
                  icon="thumb_down"
                  accent="critical"
                />
              </>
            )}
          </div>
        </div>
      </div>

      {clusters.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-4">
          {clusters.map((c) => (
            <div key={c.cluster} className="card-surface rounded p-4 flex items-center justify-between">
              <div>
                <div className="font-label-sm text-[12px] text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px]">location_on</span>
                  {c.cluster}
                </div>
                <div className="font-label-xs text-[9px] text-on-surface-variant/60 mt-1">
                  {c.total_gpus} GPUs · avg {c.average_temperature.toFixed(0)}°C · queue {c.total_queue}
                </div>
              </div>
              <div className="flex gap-2">
                <span className="font-label-xs text-[9px] text-status-healthy">{c.healthy_gpus}✓</span>
                <span className="font-label-xs text-[9px] text-status-warning">{c.warning_gpus}!</span>
                <span className="font-label-xs text-[9px] text-status-critical">{c.critical_gpus}✕</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card-surface rounded p-5">
          <h2 className="section-title mb-4">
            Cluster Temperature — Risk Gradient (°C)
          </h2>
          {isLoading ? <ChartSkeleton /> : (
            <GradientAreaChart data={tempSeries} unit="°C" dangerAt={90} warnAt={70} gradientId="tempGradient" />
          )}
        </div>
        <div className="card-surface rounded p-5">
          <h2 className="section-title mb-4">
            Cluster Usage — Risk Gradient (%)
          </h2>
          {isLoading ? <ChartSkeleton /> : (
            <GradientAreaChart data={usageSeries} unit="%" dangerAt={90} warnAt={70} gradientId="usageGradient" />
          )}
        </div>
      </div>

      <div className="card-surface rounded p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="section-title">
            Cluster Heatmap — click a GPU for a What-if simulation
          </h2>
          <span className="font-label-xs text-[8px] text-on-surface-variant/50 uppercase">
            blue=cold · green=healthy · amber=warm · red=hot
          </span>
        </div>
        <GpuHeatmap gpus={dashboard?.gpus ?? []} onSelect={(g) => setWhatifGpuId(g.id)} />
      </div>

      {whatifGpuId !== null && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setWhatifGpuId(null)}>
          <div className="card-surface rounded p-6 max-w-sm w-full flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-label-sm text-[13px] text-primary">
                What-if Simulation — {dashboard?.gpus.find((g) => g.id === whatifGpuId)?.name}
              </h3>
              <button onClick={() => setWhatifGpuId(null)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <p className="font-label-xs text-[10px] text-on-surface-variant/70">
              Force this GPU into a scenario and watch the Health Agent react live.
            </p>
            <div className="flex flex-col gap-2">
              {SCENARIOS.map((s) => (
                <button
                  key={s.key}
                  disabled={whatifMutation.isPending}
                  onClick={() => whatifMutation.mutate({ id: whatifGpuId, scenario: s.key })}
                  className="flex items-center gap-2 px-3 py-2.5 rounded border border-outline-variant hover:border-outline hover:bg-surface-container font-label-sm text-[12px] transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">{s.icon}</span>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card-surface rounded p-5">
          <h2 className="section-title mb-4">
            GPU Fleet
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {dashboard?.gpus.map((gpu) => (
              <div
                key={gpu.id}
                className={`border rounded p-3 flex flex-col gap-2 transition-all ${
                  gpu.status === "critical" ? "accent-critical" : gpu.status === "warning" ? "accent-warning" : "accent-healthy border-outline-variant"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-[11px] text-on-surface truncate">{gpu.name}</span>
                  <StatusBadge status={gpu.status} />
                </div>
                <span className="font-label-xs text-[8px] text-on-surface-variant/50 uppercase -mt-1">{gpu.cluster}</span>
                <GaugeBar label="Usage" value={gpu.usage} />
                <GaugeBar label="Temp" value={gpu.temperature} max={100} suffix="°C" danger={90} />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="card-surface rounded p-5">
            <h2 className="section-title mb-3">
              Recent Predictions
            </h2>
            <ul className="space-y-2">
              {dashboard?.recent_predictions.slice(0, 5).map((p) => (
                <li key={p.id} className="font-label-xs text-[10px] text-on-surface-variant border-b border-outline-variant/50 pb-2">
                  GPU #{p.gpu_id}: <span className="text-on-surface">{p.failure_probability.toFixed(0)}%</span> risk — {p.reason}
                </li>
              ))}
              {(!dashboard || dashboard.recent_predictions.length === 0) && (
                <EmptyState title="No predictions yet" hint="They will appear as the Health Agent runs" compact />
              )}
            </ul>
          </div>

          <div className="card-surface rounded p-5">
            <h2 className="section-title mb-3">
              Live Activity Feed
            </h2>
            <ul className="space-y-1">
              {dashboard?.recent_decisions.slice(0, 6).map((d) => (
                <li key={d.id} className="border-b border-outline-variant/50 last:border-0">
                  <button
                    onClick={() => setExpandedDecisionId((cur) => (cur === d.id ? null : d.id))}
                    className="w-full flex items-start gap-1.5 text-left py-2 group"
                  >
                    <span
                      className="material-symbols-outlined text-[13px] mt-0.5 shrink-0 transition-transform text-on-surface-variant/50 group-hover:text-on-surface-variant"
                      style={{ transform: expandedDecisionId === d.id ? "rotate(90deg)" : "none" }}
                    >
                      chevron_right
                    </span>
                    <span className="font-label-xs text-[10px] text-on-surface-variant">
                      <span className="uppercase text-on-surface">{d.decision_type}</span>: {d.decision}
                    </span>
                  </button>
                  {expandedDecisionId === d.id && (
                    <div className="ml-5 mb-2.5 -mt-1 rounded-lg px-3 py-2 font-label-xs text-[10px] leading-relaxed text-on-surface-variant/90" style={{ background: "rgba(124,107,255,0.06)", border: "1px solid rgba(124,107,255,0.18)" }}>
                      <span className="flex items-center gap-1.5 mb-1" style={{ color: "#7c9bff" }}>
                        <span className="material-symbols-outlined text-[13px]">psychology</span>
                        <span className="font-label-xs text-[9px] uppercase tracking-wider">Explain Agent</span>
                      </span>
                      {d.explanation}
                    </div>
                  )}
                </li>
              ))}
              {(!dashboard || dashboard.recent_decisions.length === 0) && (
                <EmptyState title="No decisions logged yet" hint="Submit a job to see agent decisions" compact />
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

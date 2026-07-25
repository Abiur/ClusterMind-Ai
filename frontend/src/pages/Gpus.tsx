import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, type GPU } from "../lib/api";
import { useAuth } from "../lib/useAuth";
import StatusBadge from "../components/StatusBadge";
import RadialGauge from "../components/RadialGauge";
import GpuHeatmap from "../components/GpuHeatmap";
import Sparkline from "../components/Sparkline";
import { GpuCardSkeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";
import FailurePredictionModal from "../components/FailurePredictionModal";

const SCENARIOS: { key: "overheat" | "overload" | "reset" | "idle"; label: string; icon: string }[] = [
  { key: "overheat", label: "Force Overheat", icon: "local_fire_department" },
  { key: "overload", label: "Force Overload", icon: "speed" },
  { key: "idle", label: "Force Idle (demo savings)", icon: "bedtime" },
  { key: "reset", label: "Reset to Normal", icon: "restart_alt" },
];

const MODELS = ["NVIDIA H100 SXM5", "NVIDIA A100 80GB", "NVIDIA RTX 6000 Ada", "NVIDIA L40S"];
const MEMORY_OPTIONS = [24, 40, 48, 64, 80, 141];
const RATE_PER_GB_BDT = 15;
const MIN_HOURLY_BDT = 300;
const estimatedHourlyBdt = (gb: number) => Math.max(gb * RATE_PER_GB_BDT, MIN_HOURLY_BDT);

export default function GpusPage() {
  const [view, setView] = useState<"grid" | "heatmap">("grid");
  const [clusterFilter, setClusterFilter] = useState<string>("all");
  const [whatifGpu, setWhatifGpu] = useState<GPU | null>(null);
  const [migGpu, setMigGpu] = useState<GPU | null>(null);
  const [predictGpu, setPredictGpu] = useState<GPU | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showMyRequests, setShowMyRequests] = useState(false);
  const [newCluster, setNewCluster] = useState("Dhaka-DC");
  const [newModel, setNewModel] = useState(MODELS[0]);
  const [newMemory, setNewMemory] = useState(80);
  const { operatorId } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["gpus"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 2000,
  });

  const { data: clustersData } = useQuery({
    queryKey: ["clusters"],
    queryFn: () => endpoints.clusters(),
    refetchInterval: 3000,
  });

  const { data: historyData } = useQuery({
    queryKey: ["history-all-gpus-page"],
    queryFn: () => endpoints.history(undefined, 300),
    refetchInterval: 4000,
  });

  const usageTrendByGpu = new Map<number, number[]>();
  (historyData?.data ?? []).forEach((p) => {
    if (!usageTrendByGpu.has(p.gpu_id)) usageTrendByGpu.set(p.gpu_id, []);
    usageTrendByGpu.get(p.gpu_id)!.push(p.usage);
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["gpus"] });
    queryClient.invalidateQueries({ queryKey: ["clusters"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["gpu-alerts"] });
  };

  const migMutation = useMutation({
    mutationFn: (vars: { id: number; enabled: boolean }) => endpoints.toggleMig(vars.id, vars.enabled),
    onSuccess: (res, vars) => {
      toast.success(
        vars.enabled ? `MIG enabled on ${res.data.name} (${res.data.mig_total_slices} slices)` : `MIG disabled on ${res.data.name}`
      );
      invalidate();
      setMigGpu(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || "Failed to change MIG mode."),
  });

  const requestGpuMutation = useMutation({
    mutationFn: () =>
      endpoints.requestGpu({
        requested_by: operatorId ?? "OPERATOR-01",
        model_name: newModel,
        cluster: newCluster,
        memory_total: newMemory,
      }),
    onSuccess: (res) => {
      if (res.data.admin_online) {
        toast.success(res.data.message);
      } else {
        toast.warning(res.data.message, { duration: 6000 });
      }
      queryClient.invalidateQueries({ queryKey: ["gpu-requests"] });
      setShowAdd(false);
    },
    onError: () => toast.error("Failed to submit GPU request."),
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) => endpoints.removeGpu(id),
    onSuccess: () => {
      toast.success("GPU removed from cluster.");
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || "Failed to remove GPU."),
  });

  const whatifMutation = useMutation({
    mutationFn: (vars: { id: number; scenario: "overheat" | "overload" | "reset" | "idle" }) =>
      endpoints.whatif(vars.id, vars.scenario),
    onSuccess: (res, vars) => {
      const r = res.data;
      if (vars.scenario === "idle") {
        toast.success(`💤 ${r.gpu.name} marked idle — a cost-saving recommendation was just logged.`, {
          description: "Check the Optimization page to see the ৳ savings.",
          duration: 6000,
        });
      } else {
        const toastFn = r.status_after === "critical" ? toast.error : toast.success;
        toastFn(`⚡ ${r.gpu.name} → ${r.status_after.toUpperCase()}`, { description: r.agent_reaction, duration: 6000 });
      }
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["optimizations"] });
      setWhatifGpu(null);
    },
    onError: () => toast.error("What-if simulation failed."),
  });

  const { data: myRequestsData } = useQuery({
    queryKey: ["gpu-requests", "mine", operatorId],
    queryFn: () => endpoints.gpuRequests({ requested_by: operatorId ?? "OPERATOR-01" }),
    refetchInterval: 4000,
    enabled: !!operatorId,
  });
  const myRequests = myRequestsData?.data ?? [];
  const myPendingCount = myRequests.filter((r) => r.status === "pending").length;

  const gpus = data?.data ?? [];
  const clusters = ["all", ...new Set((clustersData?.data ?? []).map((c) => c.cluster))];
  const filtered = clusterFilter === "all" ? gpus : gpus.filter((g) => g.cluster === clusterFilter);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">GPU Fleet</h1>
          <p className="page-subtitle">
            Live telemetry — updates every 2 seconds from the cluster simulator.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded border border-outline-variant overflow-hidden">
            <button
              onClick={() => setView("grid")}
              className={`px-3 py-2 font-label-xs text-[9px] uppercase tracking-wider btn-interactive ${view === "grid" ? "bg-surface-container-high text-primary" : "text-on-surface-variant"}`}
            >
              Grid
            </button>
            <button
              onClick={() => setView("heatmap")}
              className={`px-3 py-2 font-label-xs text-[9px] uppercase tracking-wider btn-interactive ${view === "heatmap" ? "bg-surface-container-high text-primary" : "text-on-surface-variant"}`}
            >
              Heatmap
            </button>
          </div>
          <button
            onClick={() => setShowMyRequests(true)}
            className="relative flex items-center gap-1.5 border border-outline-variant font-label-xs text-[10px] font-bold px-3 py-2 rounded uppercase tracking-wider text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all btn-interactive"
          >
            <span className="material-symbols-outlined text-[16px]">fact_check</span>
            My Requests
            {myPendingCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-status-warning text-[9px] font-bold flex items-center justify-center text-black">
                {myPendingCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-1.5 bg-primary text-on-primary font-label-xs text-[10px] font-bold px-3 py-2 rounded uppercase tracking-wider hover:opacity-90 transition-all btn-interactive"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            Request GPU
          </button>
        </div>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {clusters.map((c) => (
          <button
            key={c}
            onClick={() => setClusterFilter(c)}
            className={`px-3 py-1.5 rounded font-label-xs text-[9px] uppercase tracking-wider border transition-colors ${
              clusterFilter === c
                ? "bg-surface-container-high border-outline text-primary"
                : "border-outline-variant text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <GpuCardSkeleton key={i} />
          ))}
        </div>
      )}

      {!isLoading && view === "heatmap" ? (
        <div className="card-surface rounded p-5">
          <GpuHeatmap gpus={filtered} onSelect={setWhatifGpu} />
        </div>
      ) : !isLoading && filtered.length === 0 ? (
        <div className="card-surface rounded p-5">
          <EmptyState title="No GPUs match this filter" hint="Try a different cluster, or add a new node" />
        </div>
      ) : !isLoading ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((gpu) => {
            const memPct = gpu.memory_total ? (gpu.memory_used / gpu.memory_total) * 100 : 0;
            const accent =
              gpu.status === "critical" ? "accent-critical" : gpu.status === "warning" ? "accent-warning" : "accent-healthy";
            const trend = (usageTrendByGpu.get(gpu.id) ?? []).slice(-16);
            return (
              <div key={gpu.id} className={`card-surface rounded p-5 flex flex-col gap-4 border ${accent}`}>
                <div className="flex items-start justify-between">
                  <div className="min-w-0">
                    <h3 className="font-label-sm text-[12px] text-on-surface truncate">{gpu.name}</h3>
                    <span className="font-label-xs text-[9px] text-on-surface-variant/60 uppercase">
                      {gpu.cluster} · risk {gpu.failure_risk.toFixed(0)}%
                    </span>
                  </div>
                  <StatusBadge status={gpu.status} />
                </div>

                <div className="grid grid-cols-3 gap-1">
                  <RadialGauge label="Usage" value={gpu.usage} />
                  <RadialGauge label="Temp" value={gpu.temperature} max={100} suffix="°C" danger={90} warn={70} />
                  <RadialGauge label="Mem" value={memPct} />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="font-label-xs text-[8px] uppercase text-on-surface-variant/50">Usage trend · 5min</span>
                  <Sparkline data={trend} width={110} height={32} />
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-outline-variant text-center">
                  <div>
                    <div className="font-label-sm text-[13px] text-on-surface">{gpu.queue_length}</div>
                    <div className="font-label-xs text-[8px] uppercase text-on-surface-variant/60">Queue</div>
                  </div>
                  <div>
                    <div className="font-label-sm text-[13px] text-on-surface">
                      {(gpu.memory_total - gpu.memory_used).toFixed(0)}GB
                    </div>
                    <div className="font-label-xs text-[8px] uppercase text-on-surface-variant/60">Free Mem</div>
                  </div>
                  <div>
                    <div className="font-label-sm text-[13px] text-on-surface">{gpu.power.toFixed(0)}W</div>
                    <div className="font-label-xs text-[8px] uppercase text-on-surface-variant/60">Power</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-3 border-t border-outline-variant/60 font-label-xs text-[8px] text-on-surface-variant/60 uppercase">
                  <div>Driver <span className="text-on-surface-variant normal-case">{gpu.driver_version}</span></div>
                  <div>Firmware <span className="text-on-surface-variant normal-case">{gpu.firmware_version}</span></div>
                  <div>Uptime <span className="text-on-surface-variant">{gpu.uptime_hours.toFixed(1)}h</span></div>
                  <div>
                    ECC errors{" "}
                    <span className={gpu.ecc_errors > 0 ? "text-status-warning" : "text-on-surface-variant"}>
                      {gpu.ecc_errors}
                    </span>
                  </div>
                </div>

                {gpu.mig_enabled && (
                  <div className="flex items-center gap-2 -mt-1">
                    <span className="material-symbols-outlined text-[13px]" style={{ color: "#27d0ff" }}>grid_view</span>
                    <div className="flex-1 h-1.5 bg-surface-container-high rounded-full overflow-hidden flex gap-[1px]">
                      {Array.from({ length: gpu.mig_total_slices }).map((_, i) => (
                        <div
                          key={i}
                          className="flex-1 h-full transition-colors"
                          style={{
                            background:
                              i < gpu.mig_used_slices
                                ? `hsl(${190 + i * 18}, 90%, 60%)`
                                : "var(--color-surface-container-highest)",
                          }}
                        />
                      ))}
                    </div>
                    <span className="font-label-xs text-[8px] text-on-surface-variant/60 tabular-nums">
                      {gpu.mig_used_slices}/{gpu.mig_total_slices}
                    </span>
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setWhatifGpu(gpu)}
                    className="flex-1 flex items-center justify-center gap-1.5 border border-outline-variant hover:border-outline rounded py-2 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors btn-interactive"
                  >
                    <span className="material-symbols-outlined text-[14px]">science</span>
                    What-if
                  </button>
                  <button
                    onClick={() => setPredictGpu(gpu)}
                    title="Predict failure trend (ML early-warning demo)"
                    className="flex items-center justify-center gap-1.5 border border-outline-variant hover:border-outline rounded py-2 px-3 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors btn-interactive"
                  >
                    <span className="material-symbols-outlined text-[14px]" style={{ color: "#ffb648" }}>
                      monitor_heart
                    </span>
                  </button>
                  <button
                    onClick={() => setMigGpu(gpu)}
                    title="Configure MIG partitioning"
                    className={`flex items-center justify-center gap-1.5 border rounded py-2 px-3 font-label-xs text-[9px] uppercase tracking-wider transition-colors btn-interactive ${
                      gpu.mig_enabled
                        ? "text-primary"
                        : "border-outline-variant text-on-surface-variant hover:text-on-surface"
                    }`}
                    style={gpu.mig_enabled ? { borderColor: "rgba(39,208,255,0.5)" } : undefined}
                  >
                    <span className="material-symbols-outlined text-[14px]">grid_view</span>
                  </button>
                  <button
                    onClick={() => removeMutation.mutate(gpu.id)}
                    disabled={removeMutation.isPending}
                    className="flex items-center justify-center gap-1.5 border border-outline-variant hover:border-status-critical hover:text-status-critical rounded py-2 px-3 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant transition-colors disabled:opacity-50 btn-interactive"
                  >
                    <span className="material-symbols-outlined text-[14px]">delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {showAdd && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowAdd(false)}>
          <div className="card-surface rounded p-6 max-w-sm w-full flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-label-sm text-[13px] text-primary">Request New GPU Node</h3>
              <button onClick={() => setShowAdd(false)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <p className="font-label-xs text-[10px] text-on-surface-variant/70 -mt-2">
              This goes to an admin for approval — it won't join the cluster until approved.
            </p>
            <div className="flex flex-col gap-1.5">
              <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Model</label>
              <select
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none"
              >
                {MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Cluster</label>
                <select
                  value={newCluster}
                  onChange={(e) => setNewCluster(e.target.value)}
                  className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none"
                >
                  <option value="Dhaka-DC">Dhaka-DC</option>
                  <option value="Singapore-DC">Singapore-DC</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">VRAM (GB)</label>
                <select
                  value={newMemory}
                  onChange={(e) => setNewMemory(Number(e.target.value))}
                  className="bg-surface-container-lowest border border-outline focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none"
                >
                  {MEMORY_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}GB
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2.5 flex items-center justify-between">
              <span className="font-label-xs text-[10px] uppercase text-on-surface-variant">Est. running cost</span>
              <span className="font-label-sm text-[13px] font-bold" style={{ color: "#ff9f4a" }}>
                ৳{estimatedHourlyBdt(newMemory).toLocaleString()}/hr
              </span>
            </div>
            <button
              onClick={() => requestGpuMutation.mutate()}
              disabled={requestGpuMutation.isPending}
              className="mt-1 bg-primary text-on-primary font-label-sm font-bold py-3 rounded uppercase tracking-[0.15em] hover:opacity-90 transition-all btn-interactive disabled:opacity-60"
            >
              {requestGpuMutation.isPending ? "Submitting..." : "Send Request to Admin"}
            </button>
          </div>
        </div>
      )}

      {showMyRequests && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowMyRequests(false)}>
          <div className="card-surface rounded p-6 max-w-md w-full flex flex-col gap-4 max-h-[80vh]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-label-sm text-[13px] text-primary">My GPU Requests</h3>
              <button onClick={() => setShowMyRequests(false)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-2.5 overflow-y-auto">
              {myRequests.length === 0 && (
                <EmptyState title="No requests yet" hint="Request a GPU node above to see it tracked here" compact />
              )}
              {myRequests.map((r) => {
                const statusColor =
                  r.status === "approved" ? "#3ddc84" : r.status === "rejected" ? "#ff5b7f" : "#ffb648";
                return (
                  <div key={r.id} className="rounded-lg border border-outline-variant p-3 flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-label-sm text-[12px] text-on-surface">{r.model_name}</span>
                      <span
                        className="font-label-xs text-[9px] uppercase px-2 py-0.5 rounded-full"
                        style={{ background: `${statusColor}22`, color: statusColor }}
                      >
                        {r.status}
                      </span>
                    </div>
                    <span className="font-label-xs text-[10px] text-on-surface-variant">
                      {r.cluster} · {r.memory_total.toFixed(0)}GB · {new Date(r.created_at).toLocaleString()}
                    </span>
                    {r.status === "pending" && !r.admin_online_at_request && (
                      <span className="font-label-xs text-[9px] text-status-critical">
                        No admin was online when filed — still queued.
                      </span>
                    )}
                    {r.review_note && (
                      <span className="font-label-xs text-[10px] text-on-surface-variant/70 italic">"{r.review_note}"</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {whatifGpu && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setWhatifGpu(null)}>
          <div className="card-surface rounded p-6 max-w-sm w-full flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-label-sm text-[13px] text-primary">What-if — {whatifGpu.name}</h3>
              <button onClick={() => setWhatifGpu(null)} className="text-on-surface-variant hover:text-on-surface">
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
                  onClick={() => whatifMutation.mutate({ id: whatifGpu.id, scenario: s.key })}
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
      {migGpu && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setMigGpu(null)}>
          <div className="card-surface rounded p-6 max-w-sm w-full flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-label-sm text-[13px] text-primary">MIG Partitioning — {migGpu.name}</h3>
              <button onClick={() => setMigGpu(null)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <p className="font-label-xs text-[10px] text-on-surface-variant/70">
              Simulate NVIDIA Multi-Instance GPU: slice this card into isolated instances so several small jobs
              can share it at once instead of queuing behind each other.
            </p>
            {migGpu.mig_enabled ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-surface-container-high rounded-full overflow-hidden flex gap-[1px]">
                    {Array.from({ length: migGpu.mig_total_slices }).map((_, i) => (
                      <div
                        key={i}
                        className="flex-1 h-full transition-colors"
                        style={{
                          background:
                            i < migGpu.mig_used_slices
                              ? `hsl(${190 + i * 18}, 90%, 60%)`
                              : "var(--color-surface-container-highest)",
                        }}
                      />
                    ))}
                  </div>
                  <span className="font-label-xs text-[9px] text-on-surface-variant tabular-nums">
                    {migGpu.mig_used_slices}/{migGpu.mig_total_slices}
                  </span>
                </div>
                <button
                  disabled={migMutation.isPending}
                  onClick={() => migMutation.mutate({ id: migGpu.id, enabled: false })}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded border border-outline-variant hover:border-status-critical hover:text-status-critical font-label-sm text-[12px] transition-colors disabled:opacity-50 btn-interactive"
                >
                  Disable MIG
                </button>
              </>
            ) : (
              <button
                disabled={migMutation.isPending}
                onClick={() => migMutation.mutate({ id: migGpu.id, enabled: true })}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded border border-outline-variant hover:border-outline hover:bg-surface-container font-label-sm text-[12px] transition-colors disabled:opacity-50 btn-interactive"
              >
                <span className="material-symbols-outlined text-[16px]">grid_view</span>
                Enable MIG (7 instances)
              </button>
            )}
          </div>
        </div>
      )}

      {predictGpu && <FailurePredictionModal gpu={predictGpu} onClose={() => setPredictGpu(null)} />}
    </div>
  );
}

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { endpoints, type WowMomentResult, type DemoScenarioResult } from "../lib/api";
import { useTheme } from "../lib/useTheme";
import AgentTracePipeline from "../components/AgentTracePipeline";
import StatCard from "../components/StatCard";

export default function LiveDemoPage() {
  const { isLight } = useTheme();
  const queryClient = useQueryClient();
  const [visibleSteps, setVisibleSteps] = useState(0);
  const [showExplain, setShowExplain] = useState(false);
  const [phase, setPhase] = useState<"idle" | "stressing" | "done">("idle");

  const { data: gpuData } = useQuery({
    queryKey: ["gpus"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 4000,
  });
  const gpus = gpuData?.data ?? [];

  const { data: chaosData } = useQuery({
    queryKey: ["chaos-status"],
    queryFn: () => endpoints.chaosStatus(),
    refetchInterval: 3000,
  });
  const chaos = chaosData?.data;

  const { data: chaosEventsData } = useQuery({
    queryKey: ["chaos-events"],
    queryFn: () => endpoints.chaosEvents(15),
    refetchInterval: chaos?.enabled ? 3000 : false,
    enabled: !!chaos?.enabled,
  });
  const chaosEvents = chaosEventsData?.data ?? [];

  const CHAOS_KIND_META: Record<string, { icon: string; color: string; label: string }> = {
    overheat_spike: { icon: "local_fire_department", color: "#ff5b7f", label: "Overheat Spike" },
    overload_spike: { icon: "speed", color: "#ffb648", label: "Overload Spike" },
    power_surge: { icon: "bolt", color: "#7c6bff", label: "Power Surge" },
    ecc_burst: { icon: "memory", color: "#22d3ee", label: "ECC Burst" },
  };

  const parseChaosKind = (decision: string): string | null => {
    const m = decision.match(/Chaos event:\s*([a-z]+ [a-z]+)/i);
    if (!m) return null;
    return m[1].trim().replace(/ /g, "_").toLowerCase();
  };

  const timeAgo = (iso: string): string => {
    const diffMs = Date.now() - new Date(iso.endsWith("Z") ? iso : iso + "Z").getTime();
    const s = Math.max(0, Math.floor(diffMs / 1000));
    if (s < 5) return "just now";
    if (s < 60) return `${s}s ago`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return `${h}h ago`;
  };

  const [gpuId, setGpuId] = useState<string>("");

  const wowMutation = useMutation({
    mutationFn: () => endpoints.wowMoment(gpuId ? { gpu_id: Number(gpuId) } : {}),
    onMutate: () => {
      setPhase("stressing");
      setVisibleSteps(0);
      setShowExplain(false);
    },
    onSuccess: (res) => {
      const result = res.data;
      // Reveal the telemetry trace step-by-step so the temperature/risk
      // climb reads as it "happening live" instead of appearing all at once.
      result.trace.forEach((_, i) => {
        setTimeout(() => setVisibleSteps((v) => Math.max(v, i + 1)), i * 260);
      });
      setTimeout(() => {
        setPhase("done");
        if (result.migrated_jobs.length > 0) {
          toast.success(
            `🚀 Auto-migrated ${result.migrated_jobs.length} job(s) off ${result.gpu_name} → ${result.migration_target_gpu}`,
            { duration: 6000 }
          );
        } else if (result.critical_step != null) {
          toast.warning(result.migration_reason || "GPU went critical — no safe migration target found.", {
            duration: 6000,
          });
        } else {
          toast.info("Stress test completed without reaching critical — try more steps.");
        }
      }, result.trace.length * 260 + 200);
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["logs"] });
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
    onError: (err: any) => {
      setPhase("idle");
      toast.error(err?.response?.data?.detail || "Demo failed to run.");
    },
  });

  const chaosMutation = useMutation({
    mutationFn: (enable: boolean) => (enable ? endpoints.chaosStart() : endpoints.chaosStop()),
    onSuccess: (res) => {
      toast.success(res.data.enabled ? "⚡ Chaos Mode enabled — random failures incoming." : "Chaos Mode disabled.");
      queryClient.invalidateQueries({ queryKey: ["chaos-status"] });
    },
  });

  // --- Decision Confidence Engine scenario demo buttons -------------------
  const [scenarioResult, setScenarioResult] = useState<DemoScenarioResult | null>(null);
  const [showScenarioExplain, setShowScenarioExplain] = useState(false);

  const invalidateScenarioQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["decision-confidence"] });
    queryClient.invalidateQueries({ queryKey: ["agreement-rate"] });
    queryClient.invalidateQueries({ queryKey: ["approval-pending"] });
    queryClient.invalidateQueries({ queryKey: ["logs"] });
    queryClient.invalidateQueries({ queryKey: ["gpus"] });
  };

  const autoScenarioMutation = useMutation({
    mutationFn: () => endpoints.runAutoDecisionScenario(gpuId ? Number(gpuId) : undefined),
    onSuccess: (res) => {
      setScenarioResult(res.data);
      setShowScenarioExplain(false);
      toast.success(`✅ Auto-executed on ${res.data.gpu_name} — confidence ${res.data.confidence.toFixed(0)}%`);
      invalidateScenarioQueries();
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || "Scenario failed to run."),
  });

  const humanApprovalScenarioMutation = useMutation({
    mutationFn: () => endpoints.runHumanApprovalScenario(gpuId ? Number(gpuId) : undefined),
    onSuccess: (res) => {
      setScenarioResult(res.data);
      setShowScenarioExplain(false);
      toast.warning(`⚠️ Sent to Human Approval Queue — confidence ${res.data.confidence.toFixed(0)}%`);
      invalidateScenarioQueries();
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || "Scenario failed to run."),
  });

  const result: WowMomentResult | undefined = wowMutation.data?.data;
  const revealedTrace = result ? result.trace.slice(0, visibleSteps) : [];
  const gridColor = isLight ? "#dcdcdf" : "#242627";
  const axisColor = isLight ? "#55575c" : "#9a9d9e";

  return (
    <div className="flex flex-col gap-6 max-w-6xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Live Demo — Failure Prediction &amp; Auto-Migration</h1>
          <p className="page-subtitle">
            One click: stress a real GPU, watch the Health Agent predict failure before it happens, then watch the
            Scheduler Agent migrate the job off it automatically.
          </p>
        </div>
      </div>

      {/* --- Decision Confidence Engine scenario demo --- */}
      <div className="card-surface rounded p-5 flex flex-col gap-4">
        <div>
          <h2 className="section-title">Decision Confidence Engine — Scenario Demo</h2>
          <p className="font-label-xs text-[10px] text-on-surface-variant/70 mt-1">
            Two one-click scenarios, both routed through the real Decision Confidence Engine — no scripted output.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => autoScenarioMutation.mutate()}
            disabled={autoScenarioMutation.isPending || humanApprovalScenarioMutation.isPending}
            className="flex items-center gap-2 bg-status-healthy text-black font-label-sm font-bold px-5 py-2.5 rounded uppercase tracking-wider text-[11px] hover:opacity-90 transition-all btn-interactive disabled:opacity-60 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]">
              {autoScenarioMutation.isPending ? "hourglass_top" : "bolt"}
            </span>
            {autoScenarioMutation.isPending ? "Running…" : "Run Auto Decision"}
          </button>
          <button
            onClick={() => humanApprovalScenarioMutation.mutate()}
            disabled={autoScenarioMutation.isPending || humanApprovalScenarioMutation.isPending}
            className="flex items-center gap-2 bg-status-warning text-black font-label-sm font-bold px-5 py-2.5 rounded uppercase tracking-wider text-[11px] hover:opacity-90 transition-all btn-interactive disabled:opacity-60 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]">
              {humanApprovalScenarioMutation.isPending ? "hourglass_top" : "pending_actions"}
            </span>
            {humanApprovalScenarioMutation.isPending ? "Running…" : "Run Human Approval Decision"}
          </button>
          <span className="font-label-xs text-[9px] text-on-surface-variant/50 uppercase tracking-wider">
            Scenario 1: high confidence → auto executes · Scenario 2: low confidence → human approval queue
          </span>
        </div>

        {scenarioResult && (
          <div
            className="rounded-xl px-5 py-4 flex flex-col gap-3 animate-[fadeInBanner_0.35s_ease]"
            style={
              scenarioResult.scenario === "auto_execute"
                ? { background: "rgba(61,220,132,0.14)", border: "1px solid rgba(61,220,132,0.45)" }
                : { background: "rgba(255,182,72,0.14)", border: "1px solid rgba(255,182,72,0.45)" }
            }
          >
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined text-[22px]"
                style={{ color: scenarioResult.scenario === "auto_execute" ? "#3ddc84" : "#ffb648" }}
              >
                {scenarioResult.scenario === "auto_execute" ? "check_circle" : "pending_actions"}
              </span>
              <h3
                className="font-label-sm text-[14px] font-bold"
                style={{ color: scenarioResult.scenario === "auto_execute" ? "#3ddc84" : "#ffb648" }}
              >
                {scenarioResult.scenario === "auto_execute"
                  ? "AUTO_EXECUTE — decision ran immediately"
                  : "HUMAN_APPROVAL_REQUIRED — sent to Approval Queue"}
              </h3>
            </div>

            <p className="font-label-sm text-[12px] text-on-surface">{scenarioResult.narrative}</p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard label="GPU" value={scenarioResult.gpu_name} icon="memory" />
              <StatCard
                label="Confidence"
                value={scenarioResult.confidence}
                icon="insights"
                suffix="%"
                decimals={1}
                accent={scenarioResult.scenario === "auto_execute" ? "healthy" : "warning"}
              />
              <StatCard label="Decision Status" value={scenarioResult.decision_status.replace(/_/g, " ")} icon="fact_check" />
              <StatCard
                label="Approval Queue"
                value={scenarioResult.sent_to_approval_queue ? "Filed" : "Not Needed"}
                icon={scenarioResult.sent_to_approval_queue ? "inbox" : "block"}
                accent={scenarioResult.sent_to_approval_queue ? "warning" : "healthy"}
              />
            </div>

            <button
              onClick={() => setShowScenarioExplain((s) => !s)}
              className="self-start flex items-center gap-1.5 mt-1 border border-outline-variant hover:border-outline rounded px-3 py-1.5 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors btn-interactive"
            >
              <span className="material-symbols-outlined text-[14px]">psychology</span>
              {showScenarioExplain ? "Hide" : "Explain This Decision"}
            </button>

            {showScenarioExplain && scenarioResult.agent_trace.length > 0 && (
              <AgentTracePipeline steps={scenarioResult.agent_trace} />
            )}
          </div>
        )}
      </div>

      {/* --- Hero trigger card --- */}
      <div
        className="rounded-2xl p-6 flex flex-col gap-5"
        style={{
          background: "linear-gradient(155deg, rgba(124,92,255,0.10), rgba(34,211,238,0.06))",
          border: "1px solid rgba(124,92,255,0.28)",
        }}
      >
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <span
              className="flex items-center justify-center rounded-full shrink-0"
              style={{ width: 46, height: 46, background: "linear-gradient(150deg, #7c5cff, #22d3ee)" }}
            >
              <span className="material-symbols-outlined text-[24px]" style={{ color: "#0b0c0e" }}>
                bolt
              </span>
            </span>
            <div>
              <h2 className="font-label-sm text-[13px] text-on-surface">30-Second Wow Moment</h2>
              <p className="font-label-xs text-[10px] text-on-surface-variant/70 mt-0.5">
                Real GPU telemetry, real Health Agent, real Scheduler Agent — nothing scripted.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={gpuId}
              onChange={(e) => setGpuId(e.target.value)}
              className="bg-surface-container-lowest border border-outline-variant focus:border-primary rounded px-3 py-2.5 font-label-sm text-[12px] outline-none"
            >
              <option value="">Auto-pick a GPU with a running job</option>
              {gpus.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.cluster})
                </option>
              ))}
            </select>
            <button
              onClick={() => wowMutation.mutate()}
              disabled={wowMutation.isPending || phase === "stressing"}
              className="flex items-center gap-2 bg-primary text-on-primary font-label-sm font-bold px-5 py-2.5 rounded uppercase tracking-wider text-[11px] hover:opacity-90 transition-all btn-interactive disabled:opacity-60 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]">
                {phase === "stressing" ? "hourglass_top" : "play_arrow"}
              </span>
              {phase === "stressing" ? "Stressing GPU…" : "Run Live Demo"}
            </button>
          </div>
        </div>

        {result && (
          <>
            <div style={{ height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revealedTrace} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="step"
                    tick={{ fill: axisColor, fontSize: 9, fontFamily: "JetBrains Mono" }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    label={{ value: "live step (2s each)", position: "insideBottom", offset: -2, fontSize: 9, fill: axisColor }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: axisColor, fontSize: 9, fontFamily: "JetBrains Mono" }}
                    axisLine={false}
                    tickLine={false}
                    width={30}
                  />
                  <Tooltip
                    formatter={(v: number, name: string) => [`${v}${name === "risk" ? "%" : name === "temperature" ? "°C" : "%"}`, name]}
                    contentStyle={{
                      background: isLight ? "#ffffff" : "#1b1c1c",
                      border: `1px solid ${isLight ? "#dcdcdf" : "#444748"}`,
                      borderRadius: 8,
                      fontSize: 11,
                      fontFamily: "JetBrains Mono",
                    }}
                  />
                  <ReferenceLine y={40} stroke="#ffb648" strokeDasharray="4 4" label={{ value: "warning", fontSize: 9, fill: "#ffb648", position: "insideTopRight" }} />
                  <ReferenceLine y={80} stroke="#ff5b7f" strokeDasharray="4 4" label={{ value: "critical", fontSize: 9, fill: "#ff5b7f", position: "insideTopRight" }} />
                  {result.warning_step != null && visibleSteps > result.warning_step && (
                    <ReferenceLine x={result.warning_step} stroke="#ffb648" strokeWidth={1.5} />
                  )}
                  {result.critical_step != null && visibleSteps > result.critical_step && (
                    <ReferenceLine x={result.critical_step} stroke="#ff5b7f" strokeWidth={1.5} />
                  )}
                  <Line
                    type="monotone"
                    dataKey="risk"
                    stroke="#7c6bff"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="temperature"
                    stroke="#ff9f4a"
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {phase === "done" && (
              <div
                className="rounded-xl px-5 py-4 flex flex-col gap-1 animate-[fadeInBanner_0.35s_ease]"
                style={
                  result.migrated_jobs.length > 0
                    ? {
                        background: "rgba(61,220,132,0.14)",
                        border: "1px solid rgba(61,220,132,0.45)",
                      }
                    : result.critical_step != null
                    ? {
                        background: "rgba(255,182,72,0.14)",
                        border: "1px solid rgba(255,182,72,0.45)",
                      }
                    : {
                        background: "rgba(255,255,255,0.05)",
                        border: "1px solid var(--color-outline-variant)",
                      }
                }
              >
                {result.migrated_jobs.length > 0 ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[22px]" style={{ color: "#3ddc84" }}>
                        check_circle
                      </span>
                      <h3 className="font-label-sm text-[14px] font-bold" style={{ color: "#3ddc84" }}>
                        SUCCESS — Job(s) migrated automatically
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 font-label-sm text-[13px]">
                      <span className="px-2.5 py-1 rounded font-bold" style={{ background: "rgba(255,91,127,0.18)", color: "#ff5b7f" }}>
                        {result.gpu_name}
                      </span>
                      <span className="material-symbols-outlined text-[16px] text-on-surface-variant">arrow_forward</span>
                      <span className="px-2.5 py-1 rounded font-bold" style={{ background: "rgba(61,220,132,0.18)", color: "#3ddc84" }}>
                        {result.migration_target_gpu}
                      </span>
                    </div>
                  </>
                ) : result.critical_step != null ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[22px]" style={{ color: "#ffb648" }}>
                        warning
                      </span>
                      <h3 className="font-label-sm text-[14px] font-bold" style={{ color: "#ffb648" }}>
                        Critical reached but no safe migration target
                      </h3>
                    </div>
                    {result.migration_reason && (
                      <p className="font-label-sm text-[12px] text-on-surface mt-1">{result.migration_reason}</p>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[22px] text-on-surface-variant">info</span>
                    <h3 className="font-label-sm text-[13px] font-bold text-on-surface-variant">
                      Stress test completed, {result.gpu_name} stayed healthy — try more steps or pick a busier GPU
                    </h3>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard
                label="Warning At"
                value={result.warning_step != null ? `Step ${result.warning_step}` : "—"}
                icon="warning"
                accent="warning"
              />
              <StatCard
                label="Critical At"
                value={result.critical_step != null ? `Step ${result.critical_step}` : "—"}
                icon="dangerous"
                accent="critical"
              />
              <StatCard
                label="Lead Time"
                value={result.lead_time_seconds != null ? `${result.lead_time_seconds.toFixed(0)}s` : "—"}
                icon="schedule"
                accent="brand"
              />
              <StatCard label="Jobs Migrated" value={result.migrated_jobs.length} icon="move_up" accent="healthy" />
            </div>

            {phase === "done" && (
              <div
                className="rounded-lg px-4 py-3 font-label-xs text-[11px] leading-relaxed flex flex-col gap-2"
                style={{ background: "rgba(124,107,255,0.08)", border: "1px solid rgba(124,107,255,0.25)" }}
              >
                <p className="text-on-surface">{result.narrative}</p>
                {result.migrated_jobs.map((m) => (
                  <div key={m.job_id} className="flex items-center gap-2 font-label-xs text-[10px]">
                    <span className="material-symbols-outlined text-[14px]" style={{ color: "#3ddc84" }}>
                      arrow_right_alt
                    </span>
                    <span className="text-on-surface-variant">
                      '{m.job_name}' moved <b className="text-status-critical">{m.from_gpu_name}</b> →{" "}
                      <b className="text-status-healthy">{m.to_gpu_name}</b>
                    </span>
                  </div>
                ))}
                <button
                  onClick={() => setShowExplain((s) => !s)}
                  className="self-start flex items-center gap-1.5 mt-1 border border-outline-variant hover:border-outline rounded px-3 py-1.5 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors btn-interactive"
                >
                  <span className="material-symbols-outlined text-[14px]">psychology</span>
                  {showExplain ? "Hide" : "Explain This Decision"}
                </button>
              </div>
            )}

            {showExplain && result.agent_trace.length > 0 && <AgentTracePipeline steps={result.agent_trace} />}
          </>
        )}

        {!result && !wowMutation.isPending && (
          <p className="font-label-xs text-[10px] text-on-surface-variant/60">
            Picks a GPU with a running job (or the one you choose), pushes its temperature &amp; usage up step by
            step, and lets the real agents react — no fake data, no pre-recorded video.
          </p>
        )}
      </div>

      {/* --- Chaos Mode card --- */}
      <div className="card-surface rounded p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <span
              className="flex items-center justify-center rounded-full shrink-0"
              style={{
                width: 40,
                height: 40,
                background: chaos?.enabled ? "rgba(255,91,127,0.15)" : "rgba(255,255,255,0.04)",
                border: `1px solid ${chaos?.enabled ? "rgba(255,91,127,0.4)" : "var(--color-outline-variant)"}`,
              }}
            >
              <span
                className="material-symbols-outlined text-[20px]"
                style={{ color: chaos?.enabled ? "#ff5b7f" : "var(--color-on-surface-variant)" }}
              >
                thunderstorm
              </span>
            </span>
            <div>
              <h3 className="font-label-sm text-[13px] text-on-surface">Chaos Mode</h3>
              <p className="font-label-xs text-[10px] text-on-surface-variant/70 mt-0.5">
                Injects random hardware failures (overheat spikes, overload spikes, power surges, ECC bursts) onto
                random GPUs, live — a resilience stress test, not a scripted demo.
                {chaos?.enabled && (
                  <span className="ml-1" style={{ color: "#ff5b7f" }}>
                    {chaos.events} event{chaos.events === 1 ? "" : "s"} injected so far.
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            onClick={() => chaosMutation.mutate(!chaos?.enabled)}
            disabled={chaosMutation.isPending}
            className={`flex items-center gap-2 px-4 py-2.5 rounded uppercase tracking-wider text-[11px] font-bold btn-interactive transition-all disabled:opacity-60 ${
              chaos?.enabled
                ? "bg-status-critical text-black hover:opacity-90"
                : "border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-outline"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">{chaos?.enabled ? "stop" : "play_arrow"}</span>
            {chaos?.enabled ? "Stop Chaos Mode" : "Start Chaos Mode"}
          </button>
        </div>

        {chaos?.enabled && (
          <div
            className="rounded-lg border border-outline-variant overflow-hidden"
            style={{ background: "rgba(255,255,255,0.03)" }}
          >
            <div className="flex items-center gap-2 px-3 py-2 border-b border-outline-variant">
              <span className="material-symbols-outlined text-[14px] text-on-surface-variant">bolt</span>
              <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant">
                Live Event Feed
              </span>
              <span className="ml-auto flex items-center gap-1">
                <span
                  className="rounded-full"
                  style={{
                    width: 6,
                    height: 6,
                    background: "#ff5b7f",
                    animation: "chaosPulseDot 1.4s ease-in-out infinite",
                  }}
                />
                <span className="font-label-xs text-[8px] text-on-surface-variant/60">polling every 3s</span>
              </span>
            </div>
            <div className="max-h-[220px] overflow-y-auto flex flex-col gap-1.5 p-3">
              {chaosEvents.length === 0 ? (
                <p className="font-label-xs text-[10px] text-on-surface-variant/60 italic py-2 text-center">
                  Waiting for chaos event... (35% chance per tick)
                </p>
              ) : (
                chaosEvents.map((ev, i) => {
                  const kind = parseChaosKind(ev.decision);
                  const meta = (kind && CHAOS_KIND_META[kind]) || {
                    icon: "bolt",
                    color: "#9a9d9e",
                    label: "Chaos Event",
                  };
                  return (
                    <div
                      key={ev.id}
                      className="flex items-start gap-2.5 px-2.5 py-2 rounded"
                      style={{
                        background: i === 0 ? `${meta.color}14` : "transparent",
                        animation: "chaosEventFadeIn 0.4s ease",
                      }}
                    >
                      <span
                        className="flex items-center justify-center rounded-full shrink-0 mt-0.5"
                        style={{ width: 22, height: 22, background: `${meta.color}22` }}
                      >
                        <span className="material-symbols-outlined text-[13px]" style={{ color: meta.color }}>
                          {meta.icon}
                        </span>
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-label-xs text-[11px] text-on-surface truncate">{ev.decision}</p>
                        <p className="font-label-xs text-[9px] text-on-surface-variant/60 mt-0.5">
                          {meta.label} · {timeAgo(ev.created_at)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

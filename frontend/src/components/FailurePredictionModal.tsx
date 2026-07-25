import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from "recharts";
import { endpoints, type GPU } from "../lib/api";
import { useTheme } from "../lib/useTheme";

const STATUS_COLOR: Record<string, string> = {
  healthy: "#3ddc84",
  warning: "#ffb648",
  critical: "#ff5b7f",
};

export default function FailurePredictionModal({ gpu, onClose }: { gpu: GPU; onClose: () => void }) {
  const { isLight } = useTheme();

  const mutation = useMutation({
    mutationFn: () => endpoints.predictFailureDemo(gpu.id, { steps: 12, temp_step: 4.5, usage_step: 6 }),
  });

  useEffect(() => {
    mutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpu.id]);

  const result = mutation.data?.data;
  const gridColor = isLight ? "#dcdcdf" : "#242627";
  const axisColor = isLight ? "#55575c" : "#9a9d9e";

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="card-surface rounded p-6 max-w-lg w-full flex flex-col gap-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-label-sm text-[13px] text-primary flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" style={{ color: "#ffb648" }}>
              monitor_heart
            </span>
            Predictive Failure Demo — {gpu.name}
          </h3>
          <button onClick={onClose} className="text-on-surface-variant hover:text-on-surface">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <p className="font-label-xs text-[10px] text-on-surface-variant/70 -mt-2">
          Projects rising temperature &amp; usage forward and runs the real Health Agent (rule engine + trained ML
          model) at each step — a read-only projection that never touches the live GPU.
        </p>

        {mutation.isPending && (
          <div className="h-52 flex items-center justify-center">
            <span className="font-label-xs text-[11px] text-on-surface-variant animate-pulse">Running projection…</span>
          </div>
        )}

        {result && (
          <>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.trace} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="step"
                    tick={{ fill: axisColor, fontSize: 9, fontFamily: "JetBrains Mono" }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    label={{ value: "simulated step", position: "insideBottom", offset: -2, fontSize: 9, fill: axisColor }}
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
                  {result.warning_step != null && (
                    <ReferenceLine x={result.warning_step} stroke="#ffb648" strokeWidth={1.5} />
                  )}
                  {result.critical_step != null && (
                    <ReferenceLine x={result.critical_step} stroke="#ff5b7f" strokeWidth={1.5} />
                  )}
                  <Line
                    type="monotone"
                    dataKey="risk"
                    stroke="#7c6bff"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    isAnimationActive
                    animationDuration={900}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-outline-variant px-3 py-2 text-center">
                <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Warning At</div>
                <div className="font-label-sm text-[14px] font-bold mt-1" style={{ color: STATUS_COLOR.warning }}>
                  {result.warning_step != null ? `Step ${result.warning_step}` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-outline-variant px-3 py-2 text-center">
                <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Critical At</div>
                <div className="font-label-sm text-[14px] font-bold mt-1" style={{ color: STATUS_COLOR.critical }}>
                  {result.critical_step != null ? `Step ${result.critical_step}` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-outline-variant px-3 py-2 text-center">
                <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Lead Time</div>
                <div className="font-label-sm text-[14px] font-bold mt-1" style={{ color: "#27d0ff" }}>
                  {result.lead_time_seconds != null ? `${result.lead_time_seconds.toFixed(0)}s` : "—"}
                </div>
              </div>
            </div>

            <div className="rounded-lg px-3 py-2.5 font-label-xs text-[11px] leading-relaxed" style={{ background: "rgba(124,107,255,0.08)", border: "1px solid rgba(124,107,255,0.25)" }}>
              {result.narrative}
            </div>

            <button
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
              className="border border-outline-variant hover:border-outline rounded py-2 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors btn-interactive disabled:opacity-50"
            >
              Re-run Projection
            </button>
          </>
        )}
      </div>
    </div>
  );
}

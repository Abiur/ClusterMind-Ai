import { useEffect, useState } from "react";
import type { AgentTraceStep } from "../lib/api";

const AGENT_ICON: Record<string, string> = {
  fairshare: "balance",
  scheduler: "schedule",
  health: "monitor_heart",
  cost: "savings",
  explain: "psychology",
};

const STATUS_COLOR: Record<string, string> = {
  pass: "#3ddc84",
  warn: "#ffb648",
  fail: "#ff5b7f",
  info: "#27d0ff",
};

function scoreLabel(step: AgentTraceStep): string | null {
  if (step.score == null) return null;
  if (step.agent === "cost") return `৳${step.score.toLocaleString(undefined, { maximumFractionDigits: 0 })}/hr`;
  if (step.agent === "health") return `${step.score.toFixed(0)}% risk`;
  return `${step.score.toFixed(0)}%`;
}

/**
 * Animated step-by-step reveal of what each agent actually decided for this
 * job — Fair-Share (if applicable) → Scheduler → Health → Cost → Explain.
 * Every value shown here comes straight from the real agent functions run
 * server-side during scheduling; nothing here is placeholder text.
 */
export default function AgentTracePipeline({ steps }: { steps: AgentTraceStep[] }) {
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    setRevealed(0);
    if (steps.length === 0) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    steps.forEach((_, i) => {
      timers.push(setTimeout(() => setRevealed((r) => Math.max(r, i + 1)), i * 420));
    });
    return () => timers.forEach(clearTimeout);
  }, [steps]);

  if (steps.length === 0) return null;

  return (
    <div
      className="rounded-2xl p-4 flex flex-col gap-1"
      style={{
        background: "linear-gradient(160deg, rgba(39,208,255,0.05), rgba(124,107,255,0.05))",
        border: "1px solid var(--color-outline-variant)",
        backdropFilter: "blur(10px)",
      }}
    >
      <h3 className="font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant mb-2 flex items-center gap-1.5">
        <span className="material-symbols-outlined text-[15px]" style={{ color: "#7c9bff" }}>
          hub
        </span>
        Multi-Agent Reasoning Trace
      </h3>

      {steps.map((step, i) => {
        const isVisible = i < revealed;
        const color = STATUS_COLOR[step.status] ?? "#7c9bff";
        const label = scoreLabel(step);
        return (
          <div
            key={`${step.agent}-${i}`}
            className="flex gap-3 transition-all duration-500"
            style={{
              opacity: isVisible ? 1 : 0,
              transform: isVisible ? "translateY(0)" : "translateY(6px)",
            }}
          >
            <div className="flex flex-col items-center">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center border-2 shrink-0 transition-all duration-300"
                style={{
                  borderColor: isVisible ? color : "var(--color-outline-variant)",
                  background: isVisible ? `${color}1a` : "transparent",
                  boxShadow: isVisible ? `0 0 14px -2px ${color}66` : "none",
                }}
              >
                <span
                  className="material-symbols-outlined text-[16px] transition-colors duration-300"
                  style={{ color: isVisible ? color : "var(--color-on-surface-variant)" }}
                >
                  {AGENT_ICON[step.agent] ?? "bolt"}
                </span>
              </div>
              {i < steps.length - 1 && (
                <div
                  className="w-[2px] flex-1 my-1 rounded-full transition-colors duration-500"
                  style={{ background: isVisible ? `${color}55` : "var(--color-outline-variant)", minHeight: 18 }}
                />
              )}
            </div>
            <div className="pb-4 flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-label-sm text-[12px] text-on-surface font-semibold">{step.label}</span>
                {label && (
                  <span
                    className="font-label-xs text-[9px] uppercase px-1.5 py-0.5 rounded-full tabular-nums"
                    style={{ background: `${color}22`, color }}
                  >
                    {label}
                  </span>
                )}
              </div>
              <p className="font-label-xs text-[10px] text-on-surface-variant/80 mt-1 leading-relaxed">{step.detail}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

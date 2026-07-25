import { useEffect, useState } from "react";
import type { SchedulerResult } from "../lib/api";

export type OverlayPhase = "thinking" | "result" | "error";

interface SchedulingOverlayProps {
  open: boolean;
  phase: OverlayPhase;
  jobName: string;
  result: SchedulerResult | null;
  errorMessage: string | null;
  onClose: () => void;
}

const THINKING_STEPS = [
  "Parsing job requirements…",
  "Waking up the Scheduler Agent…",
  "Scanning GPU fleet telemetry…",
  "Running ML success prediction…",
  "Weighing cost & health signals…",
  "Ranking eligible GPUs…",
  "Locking in the best match…",
];

/**
 * A small full-body robot character sitting at a laptop, "typing" while it
 * scans the GPU fleet — the visual centerpiece of the full-screen takeover.
 * Built as plain SVG (no external art/assets) so it stays perfectly on-theme
 * and animates with the same CSS keyframes used elsewhere in the app.
 */
function RobotAtLaptop({
  phase,
  gpuFound,
  gpuMissing,
}: {
  phase: OverlayPhase;
  gpuFound: boolean;
  gpuMissing: boolean;
}) {
  const accent = phase === "error" ? "#ff6b6b" : gpuFound ? "#3ddc84" : "#7c5cff";
  const glow =
    phase === "error"
      ? "rgba(255,107,107,0.45)"
      : gpuFound
      ? "rgba(61,220,132,0.45)"
      : "rgba(124,92,255,0.4)";
  const thinking = phase === "thinking";

  return (
    <svg viewBox="0 0 240 220" width={210} height={193} style={{ overflow: "visible" }}>
      <defs>
        <clipPath id="ovl-screen-clip">
          <rect x={74} y={80} width={92} height={54} rx={5} />
        </clipPath>
        <radialGradient id="ovl-glow" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor={glow} stopOpacity="0.55" />
          <stop offset="100%" stopColor={glow} stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx={120} cy={120} rx={95} ry={85} fill="url(#ovl-glow)" />

      {/* floating data particles rising from the laptop toward the robot's head */}
      {thinking &&
        [0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={100 + i * 20}
            cy={95}
            r={2.6}
            fill="#22d3ee"
            style={{
              animation: `ai-data-rise 2.1s ease-in infinite`,
              animationDelay: `${i * 0.6}s`,
              opacity: 0,
            }}
          />
        ))}

      {/* --- laptop --- */}
      <g>
        {/* keyboard base */}
        <rect x={58} y={136} width={124} height={13} rx={4} fill="#1b1e23" stroke="rgba(255,255,255,0.08)" />
        <rect x={68} y={139} width={104} height={4} rx={2} fill="rgba(255,255,255,0.06)" />
        {/* screen bezel */}
        <rect x={68} y={74} width={104} height={64} rx={7} fill="#181b20" stroke="rgba(255,255,255,0.1)" />
        {/* screen surface */}
        <rect x={74} y={80} width={92} height={54} rx={5} fill="#0a0c10" />
        <g clipPath="url(#ovl-screen-clip)">
          {/* animated waveform bars = "scanning GPUs" */}
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect
              key={i}
              x={78 + i * 12.5}
              y={118}
              width={7}
              height={10}
              rx={1.5}
              fill={i % 2 === 0 ? "#7c5cff" : "#22d3ee"}
              opacity={0.85}
              style={{
                transformOrigin: `${78 + i * 12.5 + 3.5}px 128px`,
                animation: thinking ? `ai-bar-scan 1.1s ease-in-out infinite` : undefined,
                animationDelay: `${i * 0.09}s`,
              }}
            />
          ))}
          {/* sweeping scan line */}
          {thinking && (
            <rect x={74} y={80} width={92} height={2} fill={accent} opacity={0.8} style={{ animation: "ai-scan-line 1.8s linear infinite" }} />
          )}
          {!thinking && (
            <text x={120} y={112} textAnchor="middle" fontSize={20} fill={accent}>
              {gpuFound ? "✓" : gpuMissing || phase === "error" ? "✕" : ""}
            </text>
          )}
        </g>
      </g>

      {/* --- robot body (sits behind the laptop, arms reach down to keyboard) --- */}
      <g style={{ animation: thinking ? "ai-bob 2.2s ease-in-out infinite" : undefined, transformOrigin: "120px 110px" }}>
        {/* left arm */}
        <rect
          x={78}
          y={98}
          width={9}
          height={34}
          rx={4.5}
          fill="#2a2e35"
          stroke="rgba(255,255,255,0.08)"
          style={{
            transformOrigin: "82.5px 100px",
            animation: thinking ? "ai-type-tap 0.5s ease-in-out infinite" : undefined,
          }}
        />
        {/* right arm */}
        <rect
          x={153}
          y={98}
          width={9}
          height={34}
          rx={4.5}
          fill="#2a2e35"
          stroke="rgba(255,255,255,0.08)"
          style={{
            transformOrigin: "157.5px 100px",
            animation: thinking ? "ai-type-tap 0.5s ease-in-out infinite" : undefined,
            animationDelay: "0.25s",
          }}
        />

        {/* torso */}
        <rect x={90} y={44} width={60} height={56} rx={18} fill="#23262c" stroke="rgba(255,255,255,0.08)" />
        <rect x={104} y={58} width={32} height={5} rx={2.5} fill={accent} opacity={0.55} />
        <circle cx={120} cy={78} r={7} fill={accent} opacity={0.35} />
        <circle cx={120} cy={78} r={3.2} fill={accent} />

        {/* neck */}
        <rect x={112} y={32} width={16} height={14} rx={4} fill="#23262c" />

        {/* head */}
        <g>
          <rect
            x={92}
            y={4}
            width={56}
            height={40}
            rx={16}
            fill="#23262c"
            stroke="rgba(255,255,255,0.1)"
            style={{ filter: `drop-shadow(0 0 12px ${glow})` }}
          />
          {/* antenna */}
          <line x1={120} y1={4} x2={120} y2={-6} stroke="rgba(255,255,255,0.3)" strokeWidth={1.5} />
          <circle
            cx={120}
            cy={-8}
            r={3.2}
            fill={accent}
            style={{ animation: thinking ? "ai-blink 1s ease-in-out infinite" : undefined }}
          />

          {/* face / eyes */}
          {phase === "error" ? (
            <g stroke="#ff6b6b" strokeWidth={2.4} strokeLinecap="round">
              <line x1={106} y1={18} x2={114} y2={26} />
              <line x1={114} y1={18} x2={106} y2={26} />
              <line x1={126} y1={18} x2={134} y2={26} />
              <line x1={134} y1={18} x2={126} y2={26} />
            </g>
          ) : gpuFound ? (
            <g stroke="#3ddc84" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none">
              <path d="M104 23 l6 6 l12 -13" />
            </g>
          ) : gpuMissing ? (
            <g fill="#ff9b6b">
              <rect x={106} y={18} width={10} height={4} rx={2} />
              <rect x={124} y={18} width={10} height={4} rx={2} />
            </g>
          ) : (
            <>
              <circle cx={111} cy={23} r={5} fill="#22d3ee" style={{ animation: "ai-eye-scan 1.6s ease-in-out infinite" }} />
              <circle
                cx={129}
                cy={23}
                r={5}
                fill="#22d3ee"
                style={{ animation: "ai-eye-scan 1.6s ease-in-out infinite", animationDelay: "0.1s" }}
              />
            </>
          )}
        </g>
      </g>
    </svg>
  );
}

/**
 * Full-screen "AI is working on it" takeover — shown the moment a job is
 * actually submitted (not on Preview). A robot avatar "thinks" through a
 * short sequence of scheduling steps, then reveals which GPU the Scheduler
 * Agent picked. Purely presentational; all timing/state is driven by the
 * parent (Scheduler page) so this component never talks to the API itself.
 */
export default function SchedulingOverlay({
  open,
  phase,
  jobName,
  result,
  errorMessage,
  onClose,
}: SchedulingOverlayProps) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!open || phase !== "thinking") return;
    setStepIndex(0);
    const id = setInterval(() => {
      setStepIndex((i) => Math.min(i + 1, THINKING_STEPS.length - 1));
    }, 380);
    return () => clearInterval(id);
  }, [open, phase]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "thinking") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, phase, onClose]);

  if (!open) return null;

  const gpuFound = phase === "result" && result?.recommended_gpu != null;
  const gpuMissing = phase === "result" && result?.recommended_gpu == null;

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center"
      style={{
        background: "radial-gradient(circle at 50% 40%, rgba(28,32,40,0.97), rgba(6,7,9,0.99))",
        backdropFilter: "blur(6px)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="AI Scheduler working"
    >
      {/* faint animated grid backdrop */}
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(rgba(124,92,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(124,92,255,0.6) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
          animation: "ai-grid-drift 14s linear infinite",
        }}
      />

      <div className="relative flex flex-col items-center gap-7 px-6 text-center max-w-md">
        {/* --- Robot avatar: full-body robot working at a laptop --- */}
        <div className="relative flex items-center justify-center" style={{ width: 220, height: 210 }}>
          {/* orbiting scan rings */}
          <span
            className="absolute rounded-full"
            style={{
              inset: 6,
              border: `1.5px solid ${gpuMissing ? "rgba(255,107,107,0.3)" : "rgba(124,92,255,0.3)"}`,
              animation: phase === "thinking" ? "ai-ring-spin 4.5s linear infinite" : undefined,
            }}
          />
          <span
            className="absolute rounded-full"
            style={{
              inset: 22,
              border: `1.5px dashed ${gpuMissing ? "rgba(255,107,107,0.25)" : "rgba(34,211,238,0.3)"}`,
              animation: phase === "thinking" ? "ai-ring-spin-rev 3s linear infinite" : undefined,
            }}
          />
          <RobotAtLaptop phase={phase} gpuFound={gpuFound} gpuMissing={gpuMissing} />
        </div>

        {/* --- Text content --- */}
        {phase === "thinking" && (
          <div className="flex flex-col items-center gap-2">
            <h2 className="font-display-lg text-[18px] text-on-surface tracking-wide">
              AI Scheduler is working…
            </h2>
            <p className="font-label-xs text-[10px] uppercase tracking-[0.15em] text-on-surface-variant/60">
              job: {jobName || "untitled"}
            </p>
            <div className="h-5 mt-2 overflow-hidden">
              <p
                key={stepIndex}
                className="font-label-sm text-[13px]"
                style={{ color: "#a794ff", animation: "ai-line-in 0.35s ease-out" }}
              >
                {THINKING_STEPS[stepIndex]}
              </p>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              {THINKING_STEPS.map((_, i) => (
                <span
                  key={i}
                  className="rounded-full transition-all duration-300"
                  style={{
                    width: i === stepIndex ? 16 : 5,
                    height: 5,
                    background: i <= stepIndex ? "#7c5cff" : "rgba(255,255,255,0.15)",
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {phase === "result" && result && (
          <div className="flex flex-col items-center gap-3">
            <h2 className="font-display-lg text-[18px] text-on-surface tracking-wide">
              {gpuFound ? "GPU secured!" : "No GPU available"}
            </h2>
            {gpuFound ? (
              <>
                <p className="font-label-xs text-[10px] uppercase tracking-[0.15em] text-on-surface-variant/60">
                  {result.split_gpu_ids.length > 1 ? "Recommended, workable GPUs" : "Recommended, workable GPU"}
                </p>
                {result.split_gpu_ids.length > 1 ? (
                  <div className="flex flex-wrap items-center justify-center gap-2 max-w-sm">
                    {(result.split_gpu_names.length > 0
                      ? result.split_gpu_names
                      : result.split_gpu_ids.map((id) => `GPU #${id}`)
                    ).map((name, idx) => (
                      <span
                        key={`${name}-${idx}`}
                        className="px-3 py-1 rounded-full font-label-sm text-[13px]"
                        style={{
                          color: "#3ddc84",
                          background: "rgba(61,220,132,0.12)",
                          border: "1px solid rgba(61,220,132,0.35)",
                        }}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="font-display-lg text-[26px]" style={{ color: "#3ddc84" }}>
                    {result.gpu_name}
                  </p>
                )}
                <div className="flex items-center gap-5 mt-1">
                  <div className="flex flex-col items-center">
                    <span className="font-label-xs text-[8px] uppercase text-on-surface-variant/50">
                      Confidence
                    </span>
                    <span className="font-label-sm text-[13px] text-on-surface">
                      {result.confidence.toFixed(0)}%
                    </span>
                  </div>
                  <div className="w-px h-6 bg-outline-variant" />
                  <div className="flex flex-col items-center">
                    <span className="font-label-xs text-[8px] uppercase text-on-surface-variant/50">
                      Est. Time
                    </span>
                    <span className="font-label-sm text-[13px] text-on-surface">
                      {result.estimated_time.toFixed(1)}m
                    </span>
                  </div>
                  {result.split_gpu_ids.length > 1 && (
                    <>
                      <div className="w-px h-6 bg-outline-variant" />
                      <div className="flex flex-col items-center">
                        <span className="font-label-xs text-[8px] uppercase text-on-surface-variant/50">
                          GPUs
                        </span>
                        <span className="font-label-sm text-[13px] text-on-surface">
                          {result.split_gpu_ids.length}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="font-label-sm text-[12px] text-on-surface-variant max-w-sm leading-relaxed">
                {result.explanation || "No healthy GPU currently has enough free capacity for this job."}
              </p>
            )}
          </div>
        )}

        {phase === "error" && (
          <div className="flex flex-col items-center gap-2">
            <h2 className="font-display-lg text-[18px] text-on-surface tracking-wide">
              Scheduling failed
            </h2>
            <p className="font-label-sm text-[12px] text-on-surface-variant max-w-sm leading-relaxed">
              {errorMessage || "No eligible GPU found for this job."}
            </p>
          </div>
        )}

        {phase !== "thinking" && (
          <button
            onClick={onClose}
            autoFocus
            className="mt-1 bg-primary text-on-primary font-label-sm font-bold px-6 py-2.5 rounded uppercase tracking-[0.15em] flex items-center gap-2 hover:opacity-90 transition-all btn-interactive"
          >
            <span className="material-symbols-outlined text-[16px]">
              {gpuFound ? "task_alt" : "arrow_back"}
            </span>
            {gpuFound ? "View full details" : "Back to scheduler"}
          </button>
        )}
      </div>
    </div>
  );
}

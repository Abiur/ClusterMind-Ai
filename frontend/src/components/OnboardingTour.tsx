import { useEffect, useState } from "react";

const STORAGE_KEY = "clustermind_tour_seen_v1";

interface TourStep {
  icon: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    icon: "memory",
    title: "Welcome to ClusterMind AI",
    body: "This is the smart layer for your GPU cluster — a set of AI agents that schedule jobs, predict failures, and cut idle-GPU cost automatically. This quick tour covers the essentials.",
  },
  {
    icon: "schedule",
    title: "The AI Scheduler",
    body: "Submit a job and the Scheduler Agent picks the best GPU using a hybrid of rule-based scoring and an ML success model. Use Preview to dry-run a submission — see the recommendation and any preemption tradeoffs before anything is actually scheduled.",
  },
  {
    icon: "list_alt",
    title: "Job Priority Queue",
    body: "Every job's live progress, ETA, and priority is editable right in the table. Drag queued jobs to reorder them — the one at the top gets promoted to running soonest. High/critical jobs can even preempt a lower-priority running job when the cluster is full.",
  },
  {
    icon: "warning",
    title: "Predictions & Optimization",
    body: "The Health Agent watches every GPU's telemetry and flags rising failure risk before it becomes an outage. The Optimization page surfaces idle GPUs and cost-saving opportunities the Cost Agent has found.",
  },
  {
    icon: "keyboard_command_key",
    title: "One more thing",
    body: "Press ⌘K (or Ctrl+K) anywhere to open the command palette — jump to any page or run a quick action without touching the sidebar.",
  },
];

export default function OnboardingTour() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const seen = window.localStorage.getItem(STORAGE_KEY);
    if (!seen) setOpen(true);

    function handleRestart() {
      setStep(0);
      setOpen(true);
    }
    window.addEventListener("clustermind:restart-tour", handleRestart);
    return () => window.removeEventListener("clustermind:restart-tour", handleRestart);
  }, []);

  function finish() {
    window.localStorage.setItem(STORAGE_KEY, "1");
    setOpen(false);
  }

  if (!open) return null;

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center px-4"
      style={{ background: "rgba(8,9,10,0.7)", backdropFilter: "blur(3px)" }}
    >
      <div className="w-full max-w-md card-surface rounded-lg shadow-2xl overflow-hidden" style={{ animation: "palette-in 0.2s ease-out" }}>
        <div className="p-6 flex flex-col gap-4">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center"
            style={{ background: "linear-gradient(135deg, rgba(124,92,255,0.18), rgba(34,211,238,0.18))" }}
          >
            <span className="material-symbols-outlined text-[24px]" style={{ color: "var(--color-accent)" }}>
              {current.icon}
            </span>
          </div>
          <div>
            <h2 className="font-display-lg text-[17px] text-on-surface mb-2">{current.title}</h2>
            <p className="font-label-sm text-[12.5px] text-on-surface-variant leading-relaxed">{current.body}</p>
          </div>

          <div className="flex items-center gap-1.5 mt-1">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className="h-1 rounded-full transition-all duration-300"
                style={{
                  width: i === step ? "20px" : "6px",
                  background: i === step ? "var(--color-accent)" : "var(--color-outline-variant)",
                }}
              />
            ))}
          </div>

          <div className="flex items-center justify-between mt-2">
            <button
              onClick={finish}
              className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant/60 hover:text-on-surface transition-colors"
            >
              Skip
            </button>
            <div className="flex gap-2">
              {step > 0 && (
                <button
                  onClick={() => setStep((s) => s - 1)}
                  className="px-4 py-2 rounded border border-outline-variant font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface hover:border-outline transition-colors btn-interactive"
                >
                  Back
                </button>
              )}
              <button
                onClick={() => (isLast ? finish() : setStep((s) => s + 1))}
                className="px-4 py-2 rounded bg-primary text-on-primary font-label-xs text-[10px] font-bold uppercase tracking-wider hover:opacity-90 transition-all btn-interactive"
              >
                {isLast ? "Get started" : "Next"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { playLoginChime } from "../lib/useSoundEffects";

const SESSION_KEY = "clustermind-boot-splash-shown";
// Fast: reaches 100% in well under a second so it never feels like a real
// wait — it's a branding beat, not a loading spinner for actual data.
const DURATION_MS = 900;

/** True the first time the app loads in this browser tab session. */
export function shouldShowBootSplash(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) !== "1";
  } catch {
    return true;
  }
}

interface BootSplashProps {
  onDone: () => void;
}

/**
 * Full-screen "landing" boot sequence: ClusterMind AI logo + a 0→100%
 * progress sweep, then a soft chime as it hands off to the operator login
 * card. Shown once per browser session (sessionStorage-gated) so returning
 * to /login after logging out doesn't replay it every time.
 */
export default function BootSplash({ onDone }: BootSplashProps) {
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const tick = (t: number) => {
      if (startRef.current === null) startRef.current = t;
      const elapsed = t - startRef.current;
      const pct = Math.min(100, (elapsed / DURATION_MS) * 100);
      setProgress(pct);
      if (pct < 100) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        playLoginChime();
        setLeaving(true);
        setTimeout(() => {
          sessionStorage.setItem(SESSION_KEY, "1");
          onDone();
        }, 380);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="fixed inset-0 z-[1000] flex flex-col items-center justify-center bg-background transition-opacity duration-[380ms]"
      style={{ opacity: leaving ? 0 : 1 }}
      role="status"
      aria-label="Loading ClusterMind AI"
    >
      <div
        className="fixed inset-0 opacity-[0.05] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-outline-variant) 1px, transparent 1px), linear-gradient(90deg, var(--color-outline-variant) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
      />
      <div
        className="fixed w-[46vw] h-[46vw] max-w-[480px] max-h-[480px] rounded-full blur-[130px] opacity-[0.14] pointer-events-none"
        style={{ background: "var(--color-accent)" }}
      />

      <div className="relative flex flex-col items-center gap-6">
        <div className="flex items-center gap-3">
          <span
            className="material-symbols-outlined text-[34px] accent-icon"
            style={{ animation: "ai-bob 2.2s ease-in-out infinite" }}
          >
            hub
          </span>
          <span
            className="font-display-lg text-[22px] tracking-[0.14em] uppercase font-bold bg-clip-text text-transparent"
            style={{ backgroundImage: "linear-gradient(135deg, var(--color-accent), var(--color-accent-2))" }}
          >
            ClusterMind AI
          </span>
        </div>

        <div className="w-[220px] flex flex-col items-center gap-2">
          <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{
                width: `${progress}%`,
                background: "linear-gradient(90deg, var(--color-accent), var(--color-accent-2))",
                boxShadow: "0 0 10px var(--color-accent)",
              }}
            />
          </div>
          <span className="font-label-xs text-[10px] tabular-nums text-on-surface-variant/60 tracking-[0.15em]">
            {Math.round(progress)}%
          </span>
        </div>
      </div>
    </div>
  );
}

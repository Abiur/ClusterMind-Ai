import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../lib/api";

/**
 * Global connectivity diagnostics banner.
 *
 * The single most common reason a fully-working ClusterMindAI build shows
 * "nothing works" after a Vercel + Render split deploy is a configuration
 * problem, not a code bug: either
 *   1. VITE_API_URL wasn't set (or was set wrong) in the Vercel project
 *      settings, so the frontend was built pointing at localhost:8000 — or
 *   2. The Render backend isn't actually reachable (crashed, still
 *      building, or asleep on the free plan and slow to wake up).
 *
 * Every page silently fails in that situation (empty GPU list, dead
 * chatbot, broken scheduler, etc.) because every one of those features is
 * just an axios call to API_BASE_URL. This banner makes that failure mode
 * loud and actionable instead of a silent blank screen, and shows the
 * *exact* URL currently baked into the build so a misconfigured env var is
 * obvious at a glance.
 */
export default function ApiHealthBanner() {
  const [state, setState] = useState<"checking" | "ok" | "error">("checking");
  const [dismissed, setDismissed] = useState(false);
  const attemptsRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function check() {
      attemptsRef.current += 1;
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`${API_BASE_URL}/`, { signal: controller.signal });
        clearTimeout(t);
        if (!cancelled) setState(res.ok ? "ok" : "error");
      } catch {
        if (!cancelled) setState("error");
      } finally {
        if (!cancelled) {
          // Recheck periodically — covers Render free-plan cold starts,
          // which can take 30-60s to wake up after being idle.
          const delay = attemptsRef.current < 4 ? 6000 : 20000;
          timer = setTimeout(check, delay);
        }
      }
    }
    check();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  if (state !== "error" || dismissed) return null;

  const looksLocal = API_BASE_URL.includes("localhost") || API_BASE_URL.includes("127.0.0.1");

  return (
    <div className="fixed top-0 left-0 right-0 bg-[#3a0f0f] border-b border-[#e05252] text-[#ffd7d7] px-4 py-3 text-sm z-[9999] shadow-lg">
      <div className="max-w-5xl mx-auto flex items-start gap-3">
        <span className="material-symbols-outlined text-[#e05252] mt-0.5">error</span>
        <div className="flex-1">
          <p className="font-semibold text-white">Backend server-e connect kora jacche na</p>
          <p className="mt-1 opacity-90">
            Currently configured API URL: <code className="px-1 py-0.5 bg-black/30 rounded">{API_BASE_URL}</code>
          </p>
          {looksLocal ? (
            <p className="mt-1 opacity-90">
              Eita <code>localhost</code> URL — mane Vercel-e <code>VITE_API_URL</code> environment variable set kora
              nei (othoba set korar por redeploy kora hoyni). Vercel project → Settings → Environment Variables e{" "}
              <code>VITE_API_URL</code> = apnar Render backend URL diye add korun, tarpor <b>redeploy</b> korun
              (env var change korle pura redeploy lagbe, shudhu save korle hobe na).
            </p>
          ) : (
            <p className="mt-1 opacity-90">
              Ei URL ta test korun direct browser e giye: <code>{API_BASE_URL}/docs</code>. Kaj na korle Render
              dashboard e giye backend service-er logs check korun — service crash kora, build fail kora, othoba
              free-plan e "sleep" theke wake up hocche (prothom request e 30-60 second lagte pare, ektu wait kore
              refresh korun). Backend live thakle o data na dekhale, Render-er <code>ALLOWED_ORIGINS</code> env var e
              apnar Vercel URL thik ache kina check korun.
            </p>
          )}
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-[#ffd7d7]/70 hover:text-white shrink-0"
          aria-label="Dismiss"
        >
          <span className="material-symbols-outlined text-lg">close</span>
        </button>
      </div>
    </div>
  );
}

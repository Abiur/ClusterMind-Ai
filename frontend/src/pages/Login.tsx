import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { login } from "../lib/useAuth";
import { authenticateOperator } from "../lib/operatorStore";
import { endpoints, type GPU } from "../lib/api";
import { playSuccessSound, playErrorSound } from "../lib/useSoundEffects";
import BootSplash, { shouldShowBootSplash } from "../components/BootSplash";

type Phase = "idle" | "validating" | "authorized" | "rejected";

const STATUS_DOT: Record<string, string> = {
  healthy: "var(--color-status-healthy)",
  warning: "var(--color-status-warning)",
  critical: "var(--color-status-critical)",
};

export default function Login() {
  const navigate = useNavigate();
  const [showSplash, setShowSplash] = useState(shouldShowBootSplash);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [gpus, setGpus] = useState<GPU[] | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    endpoints
      .gpus()
      .then(({ data }) => setGpus(data))
      .catch(() => setGpus(null));
  }, []);

  const healthyCount = gpus?.filter((g) => g.status === "healthy").length ?? null;

  const finishLogin = (id: string) => {
    login(id || "operator-01");
    navigate("/dashboard", { replace: true });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setPhase("validating");
    setTimeout(() => {
      const operator = authenticateOperator(username, password);
      if (!operator) {
        setPhase("rejected");
        setAuthError("Invalid operator ID or password. Check with your admin.");
        playErrorSound();
        setTimeout(() => setPhase("idle"), 1400);
        return;
      }
      setPhase("authorized");
      playSuccessSound();
      setTimeout(() => finishLogin(operator.operatorId), 500);
    }, 850);
  };

  return (
    <div className="bg-background text-on-background font-body-md min-h-screen relative overflow-hidden flex flex-col">
      {showSplash && <BootSplash onDone={() => setShowSplash(false)} />}
      {/* Ambient glow layer */}
      <div
        className="fixed -top-32 -left-24 w-[50vw] h-[50vw] max-w-[520px] max-h-[520px] rounded-full blur-[120px] opacity-[0.10] pointer-events-none login-glow-drift"
        style={{ background: "var(--color-accent)" }}
      />
      <div
        className="fixed -bottom-40 -right-20 w-[50vw] h-[50vw] max-w-[560px] max-h-[560px] rounded-full blur-[130px] opacity-[0.10] pointer-events-none login-glow-drift"
        style={{ background: "var(--color-accent-2)", animationDelay: "-4s" }}
      />
      <div
        className="fixed inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-outline-variant) 1px, transparent 1px), linear-gradient(90deg, var(--color-outline-variant) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
      />

      {/* Header / brand strip */}
      <header className="relative z-20 w-full flex items-center justify-between px-6 sm:px-10 py-6 login-brand-in">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-[22px] accent-icon">hub</span>
          <span
            className="font-display-lg text-[15px] tracking-[0.14em] uppercase font-bold bg-clip-text text-transparent"
            style={{ backgroundImage: "linear-gradient(135deg, var(--color-accent), var(--color-accent-2))" }}
          >
            ClusterMind AI
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-5 text-on-surface-variant/60">
          <span className="material-symbols-outlined text-[19px]">memory</span>
          <span className="material-symbols-outlined text-[19px]">settings</span>
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-[400px]">
          {/* Frosted-glass card with spectral border */}
          <div className="relative rounded-2xl">
            <div
              className="absolute -inset-px rounded-2xl pointer-events-none"
              style={{
                background:
                  "linear-gradient(135deg, rgba(199,191,255,0.35), rgba(82,213,255,0.3), transparent 55%)",
                WebkitMask:
                  "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                WebkitMaskComposite: "xor",
                maskComposite: "exclude",
              }}
            />
            <div
              className="relative rounded-2xl p-7 sm:p-8 flex flex-col gap-6 login-card-in"
              style={{
                background: "rgba(255,255,255,0.035)",
                backdropFilter: "blur(22px) saturate(160%)",
                WebkitBackdropFilter: "blur(22px) saturate(160%)",
                boxShadow: "0 24px 60px -20px rgba(0,0,0,0.55), inset 0 1px 1px rgba(255,255,255,0.05)",
              }}
            >
              <div className="text-center">
                <h1 className="font-display-lg text-[17px] tracking-[0.1em] uppercase accent-text mb-2">
                  Operator Sign In
                </h1>
                <div
                  className="h-px w-12 mx-auto"
                  style={{ background: "linear-gradient(90deg, transparent, var(--color-accent-2), transparent)" }}
                />
              </div>

              <form className="space-y-4" onSubmit={handleSubmit}>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                    Username
                  </span>
                  <div className="relative group">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant/50 group-focus-within:text-[var(--color-accent)] transition-colors">
                      person
                    </span>
                    <input
                      className="block w-full bg-white/[0.03] border border-white/10 focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] rounded-xl pl-10 pr-4 py-3 text-[13px] text-on-surface transition-all outline-none"
                      placeholder="Enter operator ID"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                    Password
                  </span>
                  <div className="relative group">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant/50 group-focus-within:text-[var(--color-accent)] transition-colors">
                      lock
                    </span>
                    <input
                      className="block w-full bg-white/[0.03] border border-white/10 focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] rounded-xl pl-10 pr-11 py-3 text-[13px] text-on-surface transition-all outline-none"
                      placeholder="••••••••"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant/50 hover:text-on-surface transition-colors"
                      tabIndex={-1}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {showPassword ? "visibility_off" : "visibility"}
                      </span>
                    </button>
                  </div>
                </label>

                {authError && (
                  <p className="font-label-xs text-[11px] text-status-critical bg-status-critical/10 border border-status-critical/30 rounded-xl px-3 py-2">
                    {authError}
                  </p>
                )}

                <button
                  className={`w-full accent-btn font-label-sm font-semibold py-3.5 rounded-xl uppercase tracking-[0.2em] text-[12px] flex items-center justify-center gap-2 disabled:opacity-60 btn-interactive ${
                    phase === "rejected" ? "login-shake" : ""
                  }`}
                  type="submit"
                  disabled={phase === "validating" || phase === "authorized"}
                >
                  {phase === "idle" && (
                    <>
                      <span className="material-symbols-outlined text-[18px]">login</span>
                      Sign in
                    </>
                  )}
                  {phase === "validating" && (
                    <>
                      <span className="material-symbols-outlined text-[18px] animate-spin">refresh</span>
                      Signing in…
                    </>
                  )}
                  {phase === "authorized" && (
                    <>
                      <span className="material-symbols-outlined text-[18px]">check_circle</span>
                      Welcome back
                    </>
                  )}
                  {phase === "rejected" && (
                    <>
                      <span className="material-symbols-outlined text-[18px]">error</span>
                      Access denied
                    </>
                  )}
                </button>
              </form>

              {/* Live fleet pulse */}
              <div className="pt-4 border-t border-white/5 flex flex-col items-center gap-2.5">
                <div className="flex gap-1.5">
                  {(gpus ?? Array.from({ length: 8 })).map((g, i) => (
                    <span
                      key={g && "id" in g ? g.id : i}
                      className="w-2 h-2 rounded-full transition-colors duration-500 login-dot-in"
                      style={{
                        background: g && "status" in g ? STATUS_DOT[g.status] : "var(--color-surface-variant)",
                        boxShadow:
                          g && "status" in g && g.status === "healthy"
                            ? "0 0 8px var(--color-status-healthy)"
                            : undefined,
                        animationDelay: `${i * 0.04}s`,
                      }}
                      title={g && "name" in g ? g.name : undefined}
                    />
                  ))}
                </div>
                <span className="font-label-xs text-[10px] text-on-surface-variant/60 tracking-wide">
                  {healthyCount ?? "—"}/{gpus?.length ?? 8} GPUs healthy
                </span>
              </div>
            </div>
          </div>

          {/* Admin portal pill */}
          <div className="flex justify-center mt-8 login-pill-in">
            <Link
              to="/admin/login"
              className="group flex items-center gap-2.5 px-6 py-2.5 rounded-full border border-white/10 hover:border-[var(--color-accent-2)]/40 transition-all duration-300 hover:scale-105"
              style={{
                background: "rgba(255,255,255,0.03)",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
              }}
            >
              <span className="material-symbols-outlined text-[17px] accent-icon">shield_person</span>
              <span className="font-label-xs text-[10px] text-on-surface-variant group-hover:text-primary transition-colors tracking-[0.15em] uppercase">
                Administrator Portal
              </span>
            </Link>
          </div>
        </div>
      </main>

      <footer className="relative z-20 w-full flex flex-col sm:flex-row items-center justify-between gap-3 px-6 sm:px-10 py-6 text-center sm:text-left">
        <span className="font-label-xs text-[9px] text-on-surface-variant/50 tracking-wide">
          © {new Date().getFullYear()} ClusterMind AI — all systems operational
        </span>
        <nav className="flex gap-6">
          <span className="font-label-xs text-[9px] text-on-surface-variant/40 uppercase tracking-[0.15em]">
            Terminal
          </span>
          <span className="font-label-xs text-[9px] text-on-surface-variant/40 uppercase tracking-[0.15em]">
            Documentation
          </span>
          <span className="font-label-xs text-[9px] text-on-surface-variant/40 uppercase tracking-[0.15em]">
            Security
          </span>
        </nav>
      </footer>
    </div>
  );
}

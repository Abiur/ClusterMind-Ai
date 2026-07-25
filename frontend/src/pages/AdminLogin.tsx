import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { adminLogin } from "../lib/useAuth";
import { playSuccessSound, playErrorSound } from "../lib/useSoundEffects";

type Phase = "idle" | "validating" | "authorized" | "denied";

const ADMIN_ACCENT = "#2f7dff";

export default function AdminLogin() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPhase("validating");
    setTimeout(() => {
      const ok = adminLogin(username, password);
      if (ok) {
        setPhase("authorized");
        playSuccessSound();
        setTimeout(() => navigate("/admin/overview", { replace: true }), 500);
      } else {
        setPhase("denied");
        playErrorSound();
        setTimeout(() => setPhase("idle"), 1200);
      }
    }, 700);
  };

  return (
    <div className="bg-background text-on-background font-body-md min-h-screen relative overflow-hidden flex flex-col">
      <div
        className="fixed -top-32 -right-24 w-[50vw] h-[50vw] max-w-[520px] max-h-[520px] rounded-full blur-[120px] opacity-[0.14] pointer-events-none login-glow-drift"
        style={{ background: ADMIN_ACCENT }}
      />
      <div
        className="fixed -bottom-32 -left-24 w-[45vw] h-[45vw] max-w-[460px] max-h-[460px] rounded-full blur-[120px] opacity-[0.08] pointer-events-none login-glow-drift"
        style={{ background: ADMIN_ACCENT, animationDelay: "-4s" }}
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
          <span className="material-symbols-outlined text-[22px]" style={{ color: ADMIN_ACCENT }}>
            shield_person
          </span>
          <span className="font-display-lg text-[15px] tracking-[0.14em] uppercase font-bold" style={{ color: ADMIN_ACCENT }}>
            ClusterMind AI
          </span>
          <span className="font-label-xs text-[9px] uppercase tracking-[0.15em] text-on-surface-variant/50 border border-white/10 rounded-full px-2 py-0.5 ml-1">
            Admin
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-5 text-on-surface-variant/60">
          <span className="material-symbols-outlined text-[19px]">memory</span>
          <span className="material-symbols-outlined text-[19px]">settings</span>
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-[400px]">
          <div className="relative rounded-2xl">
            <div
              className="absolute -inset-px rounded-2xl pointer-events-none"
              style={{
                background: `linear-gradient(135deg, ${ADMIN_ACCENT}59, ${ADMIN_ACCENT}26, transparent 55%)`,
                WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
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
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 mx-auto border relative"
                  style={{ background: `${ADMIN_ACCENT}14`, borderColor: `${ADMIN_ACCENT}40` }}
                >
                  <span className="absolute inset-0 rounded-2xl blur-md opacity-40" style={{ background: ADMIN_ACCENT }} />
                  <span
                    className="material-symbols-outlined text-[24px] relative"
                    style={{ color: ADMIN_ACCENT, fontVariationSettings: "'FILL' 1" }}
                  >
                    admin_panel_settings
                  </span>
                </div>
                <h1 className="font-display-lg text-[17px] tracking-[0.1em] uppercase mb-1" style={{ color: ADMIN_ACCENT }}>
                  Administrator Sign In
                </h1>
                <p className="font-label-xs text-[9px] text-on-surface-variant/60 uppercase tracking-wider mb-2">
                  Restricted access · audit-logged
                </p>
                <div
                  className="h-px w-12 mx-auto"
                  style={{ background: `linear-gradient(90deg, transparent, ${ADMIN_ACCENT}, transparent)` }}
                />
              </div>

              <form className="space-y-4" onSubmit={handleSubmit}>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                    Username
                  </span>
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant/50">
                      person
                    </span>
                    <input
                      className="block w-full bg-white/[0.03] border border-white/10 rounded-xl pl-10 pr-4 py-3 text-[13px] text-on-surface transition-all outline-none focus:ring-1"
                      onFocus={(e) => (e.currentTarget.style.borderColor = ADMIN_ACCENT)}
                      onBlur={(e) => (e.currentTarget.style.borderColor = "")}
                      placeholder="admin"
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
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant/50">
                      lock
                    </span>
                    <input
                      className="block w-full bg-white/[0.03] border border-white/10 rounded-xl pl-10 pr-11 py-3 text-[13px] text-on-surface transition-all outline-none"
                      onFocus={(e) => (e.currentTarget.style.borderColor = ADMIN_ACCENT)}
                      onBlur={(e) => (e.currentTarget.style.borderColor = "")}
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

                {phase === "denied" && (
                  <p className="font-label-xs text-[11px] text-status-critical bg-status-critical/10 border border-status-critical/30 rounded-xl px-3 py-2">
                    Invalid credentials.
                  </p>
                )}

                <button
                  className={`w-full font-label-sm font-semibold py-3.5 rounded-xl uppercase tracking-[0.2em] text-[12px] flex items-center justify-center gap-2 transition-all disabled:opacity-60 btn-interactive ${
                    phase === "denied" ? "login-shake" : ""
                  }`}
                  style={{ background: ADMIN_ACCENT, color: "#ffffff", boxShadow: `0 0 22px ${ADMIN_ACCENT}40` }}
                  type="submit"
                  disabled={phase !== "idle" && phase !== "denied"}
                >
                  {phase === "idle" && (
                    <>
                      <span className="material-symbols-outlined text-[18px]">key</span>
                      Sign in
                    </>
                  )}
                  {phase === "validating" && (
                    <>
                      <span className="material-symbols-outlined text-[18px] animate-spin">refresh</span>
                      Verifying…
                    </>
                  )}
                  {phase === "authorized" && (
                    <>
                      <span className="material-symbols-outlined text-[18px]">check_circle</span>
                      Access granted
                    </>
                  )}
                  {phase === "denied" && (
                    <>
                      <span className="material-symbols-outlined text-[18px]">block</span>
                      Try again
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Operator portal pill */}
          <div className="flex justify-center mt-8 login-pill-in">
            <Link
              to="/login"
              className="group flex items-center gap-2.5 px-6 py-2.5 rounded-full border border-white/10 hover:border-primary/40 transition-all duration-300 hover:scale-105"
              style={{
                background: "rgba(255,255,255,0.03)",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
              }}
            >
              <span className="material-symbols-outlined text-[17px] text-on-surface-variant/60">arrow_back</span>
              <span className="font-label-xs text-[10px] text-on-surface-variant group-hover:text-primary transition-colors tracking-[0.15em] uppercase">
                Back to operator sign in
              </span>
            </Link>
          </div>
        </div>
      </main>

      <footer className="relative z-20 w-full flex flex-col sm:flex-row items-center justify-between gap-3 px-6 sm:px-10 py-6 text-center sm:text-left">
        <span className="font-label-xs text-[9px] text-on-surface-variant/50 tracking-wide">
          © {new Date().getFullYear()} ClusterMind AI — administrator console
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

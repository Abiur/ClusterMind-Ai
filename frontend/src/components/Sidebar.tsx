import { NavLink } from "react-router-dom";

type NavItem = { to: string; label: string; icon: string; title?: string };

export const NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: "grid_view" },
  { to: "/live-demo", label: "Live Demo", icon: "bolt" },
  { to: "/gpus", label: "GPUs", icon: "memory" },
  { to: "/scheduler", label: "Scheduler", icon: "schedule" },
  { to: "/jobs", label: "Job Queue", icon: "list_alt" },
  { to: "/predictions", label: "Predictions", icon: "warning" },
  { to: "/optimization", label: "Optimization", icon: "savings" },
  { to: "/logs", label: "Decision Logs", icon: "receipt_long" },
  { to: "/approval-center", label: "Approval Center", icon: "fact_check", title: "Decision Confidence and Human Handover" },
  { to: "/teams", label: "Fair-Share Teams", icon: "groups" },
  { to: "/benchmark", label: "Benchmark", icon: "leaderboard" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

export default function Sidebar() {
  return (
    <aside className="hidden md:flex flex-col w-60 shrink-0 border-r border-outline-variant bg-surface-container-lowest">
      <div className="h-16 flex items-center gap-2 px-5 border-b border-outline-variant">
        <span className="w-2 h-2 rounded-full glow-pulse" style={{ background: "linear-gradient(135deg, var(--color-accent), var(--color-accent-2))" }} />
        <span className="font-display-lg text-[15px] tracking-[0.15em] uppercase accent-text">
          ClusterMind
        </span>
      </div>

      <nav className="flex-1 px-3 py-6 space-y-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            title={item.title}
            className={({ isActive }) =>
              `relative flex items-center gap-3 pl-4 pr-3 py-2.5 rounded font-label-sm text-[12px] uppercase tracking-wider transition-all overflow-hidden ${
                isActive
                  ? "bg-surface-container-high text-primary border border-outline-variant shadow-[0_0_18px_-6px_rgba(255,255,255,0.35)]"
                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full transition-all duration-200"
                  style={
                    isActive
                      ? { background: "linear-gradient(180deg, var(--color-accent), var(--color-accent-2))", boxShadow: "0 0 10px 2px rgba(124,92,255,0.55)" }
                      : { background: "transparent" }
                  }
                />
                <span className="material-symbols-outlined text-[19px]">{item.icon}</span>
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-outline-variant space-y-3">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("clustermind:restart-tour"))}
          className="flex items-center gap-2 px-1 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant/70 hover:text-primary transition-colors"
        >
          <span className="material-symbols-outlined text-[14px]">school</span>
          Take a Tour
        </button>
        <a
          href="/admin/login"
          className="flex items-center gap-2 px-1 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant/70 hover:text-primary transition-colors"
        >
          <span className="material-symbols-outlined text-[14px]">admin_panel_settings</span>
          Admin Console
        </a>
        <div className="font-label-xs text-[9px] text-on-surface-variant/50 uppercase leading-relaxed">
          Build the Smart Layer
          <br />
          for Compute — v3.0.0
        </div>
      </div>
    </aside>
  );
}

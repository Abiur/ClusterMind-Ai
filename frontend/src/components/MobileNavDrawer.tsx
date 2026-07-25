import { NavLink } from "react-router-dom";
import { NAV_ITEMS } from "./Sidebar";

interface MobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
}

/**
 * The desktop Sidebar is `hidden` below the `md` breakpoint with nothing
 * standing in for it — on a phone there was previously no way to navigate
 * between pages at all except editing the URL. This drawer fixes that,
 * reusing the exact same NAV_ITEMS so the two never drift out of sync.
 */
export default function MobileNavDrawer({ open, onClose }: MobileNavDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] md:hidden">
      <div
        className="absolute inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="absolute left-0 top-0 bottom-0 w-72 max-w-[80vw] bg-surface-container-lowest border-r border-outline-variant flex flex-col"
        style={{ animation: "drawer-slide-in 0.2s ease-out" }}
      >
        <div className="h-16 flex items-center justify-between gap-2 px-5 border-b border-outline-variant">
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full glow-pulse"
              style={{ background: "linear-gradient(135deg, var(--color-accent), var(--color-accent-2))" }}
            />
            <span className="font-display-lg text-[15px] tracking-[0.15em] uppercase accent-text">
              ClusterMind
            </span>
          </div>
          <button onClick={onClose} className="text-on-surface-variant hover:text-on-surface transition-colors">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-6 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 pl-4 pr-3 py-3 rounded font-label-sm text-[13px] uppercase tracking-wider transition-all ${
                  isActive
                    ? "bg-surface-container-high text-primary border border-outline-variant"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-outline-variant">
          <a
            href="/admin/login"
            className="flex items-center gap-2 px-1 font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant/70 hover:text-primary transition-colors"
          >
            <span className="material-symbols-outlined text-[14px]">admin_panel_settings</span>
            Admin Console
          </a>
        </div>
      </aside>
    </div>
  );
}

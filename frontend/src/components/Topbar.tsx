import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { logout, useAuth } from "../lib/useAuth";
import { useQuery } from "@tanstack/react-query";
import { endpoints } from "../lib/api";
import { useTheme } from "../lib/useTheme";
import type { AlertItem } from "../lib/useGpuAlerts";
import type { LiveStatus } from "../lib/useLiveSocket";

const LEVEL_STYLE: Record<AlertItem["level"], string> = {
  critical: "text-status-critical",
  warning: "text-status-warning",
  healthy: "text-status-healthy",
};

const LEVEL_ICON: Record<AlertItem["level"], string> = {
  critical: "error",
  warning: "warning",
  healthy: "check_circle",
};

function timeAgo(ts: number) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

interface TopbarProps {
  alerts: AlertItem[];
  liveStatus?: LiveStatus;
  onOpenPalette?: () => void;
  onOpenMobileNav?: () => void;
}

export default function Topbar({ alerts, liveStatus = "connecting", onOpenPalette, onOpenMobileNav }: TopbarProps) {
  const [now, setNow] = useState(new Date());
  const [notifOpen, setNotifOpen] = useState(false);
  const [seenCount, setSeenCount] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);
  const notifBtnRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { operatorId } = useAuth();
  const { isLight, toggle } = useTheme();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Only listens for outside clicks while the dropdown is actually open —
  // attaching/removing per open-state (rather than once for the whole
  // component lifetime) avoids stray closes from re-renders elsewhere in
  // the app (live GPU polling, the clock tick, etc.) ever touching this
  // listener's closure. The toggle button itself is excluded via its own
  // ref, so the click that OPENS the panel can never also be read as an
  // "outside" click that immediately closes it again.
  useEffect(() => {
    if (!notifOpen) return;

    function onClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (notifBtnRef.current?.contains(target)) return;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
    }

    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setNotifOpen(false);
    }

    document.addEventListener("click", onClickOutside, true);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("click", onClickOutside, true);
      document.removeEventListener("keydown", onEscape);
    };
  }, [notifOpen]);

  const { data } = useQuery({
    queryKey: ["dashboard-stats-topbar"],
    queryFn: () => endpoints.dashboard(),
    refetchInterval: 2000,
  });

  const stats = data?.data.stats;
  const clusterStatus =
    stats && stats.critical_gpus > 0 ? "critical" : stats && stats.warning_gpus > 0 ? "warning" : "healthy";

  const statusLabel = { healthy: "Nominal", warning: "Degraded", critical: "Critical" }[clusterStatus];
  const unseen = Math.max(0, alerts.length - seenCount);

  return (
    <header className="h-16 shrink-0 border-b border-outline-variant flex items-center justify-between px-4 sm:px-6 bg-surface-container-lowest/80 backdrop-blur gap-3">
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="md:hidden text-on-surface-variant hover:text-on-surface transition-colors shrink-0"
        aria-label="Open navigation menu"
      >
        <span className="material-symbols-outlined text-[22px]">menu</span>
      </button>

      <button
        type="button"
        onClick={onOpenPalette}
        className="flex items-center gap-3 flex-1 max-w-md bg-surface-container-low border border-outline-variant hover:border-outline rounded px-3 py-2 transition-colors text-left"
      >
        <span className="material-symbols-outlined text-on-surface-variant text-[18px] shrink-0">search</span>
        <span className="hidden sm:inline font-label-sm text-[12px] text-on-surface-variant/60 flex-1 truncate">
          Search GPUs, jobs, decisions...
        </span>
        <kbd className="hidden sm:inline-flex font-label-xs text-[9px] px-1.5 py-0.5 rounded border border-outline-variant text-on-surface-variant/50 shrink-0">
          ⌘K
        </kbd>
      </button>

      <div className="flex items-center gap-2 sm:gap-5 shrink-0">
        <div
          className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded border border-outline-variant"
          title={liveStatus === "live" ? "Real-time WebSocket connected" : "Reconnecting to live feed..."}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${liveStatus === "live" ? "bg-[#3ddc84] animate-pulse" : "bg-[#e8b954]"}`}
          />
          <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant">
            {liveStatus === "live" ? "Live · WebSocket" : "Connecting..."}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded border border-outline-variant">
          <span className={`status-dot ${clusterStatus}`} />
          <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant">
            Cluster {statusLabel}
          </span>
        </div>

        <span className="font-label-sm text-[11px] text-on-surface-variant tabular-nums hidden sm:inline">
          {now.toLocaleTimeString()}
        </span>

        <div className="relative" ref={notifRef}>
          <button
            ref={notifBtnRef}
            className="text-on-surface-variant hover:text-on-surface transition-colors relative btn-interactive"
            type="button"
            onClick={() => {
              setNotifOpen((o) => !o);
              setSeenCount(alerts.length);
            }}
          >
            <span className="material-symbols-outlined text-[20px]">notifications</span>
            {unseen > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-[3px] flex items-center justify-center bg-status-critical rounded-full text-[8px] font-bold text-black">
                {unseen > 9 ? "9+" : unseen}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="notif-dropdown absolute right-0 mt-3 w-80 max-h-96 overflow-y-auto card-surface rounded shadow-2xl z-50">
              <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between sticky top-0 bg-surface-container-low">
                <span className="font-label-sm text-[11px] uppercase tracking-wider text-on-surface">
                  Recent Alerts
                </span>
                <span className="font-label-xs text-[9px] text-on-surface-variant/60">{alerts.length}</span>
              </div>
              {alerts.length === 0 ? (
                <div className="px-4 py-6 text-center">
                  <span className="material-symbols-outlined text-[26px] text-on-surface-variant/30 block mb-1">
                    notifications_off
                  </span>
                  <p className="font-label-xs text-[10px] text-on-surface-variant/50">No alerts yet — all quiet.</p>
                </div>
              ) : (
                <ul>
                  {alerts.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-start gap-2.5 px-4 py-3 border-b border-outline-variant/40 last:border-0 hover:bg-surface-container transition-colors"
                    >
                      <span
                        className={`material-symbols-outlined text-[16px] mt-0.5 ${LEVEL_STYLE[a.level]}`}
                      >
                        {LEVEL_ICON[a.level]}
                      </span>
                      <div className="min-w-0">
                        <p className="font-label-sm text-[11px] text-on-surface truncate">{a.title}</p>
                        <p className="font-label-xs text-[9px] text-on-surface-variant/70 mt-0.5 line-clamp-2">
                          {a.description}
                        </p>
                        <p className="font-label-xs text-[8px] text-on-surface-variant/40 mt-1 uppercase">
                          {timeAgo(a.createdAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <button
          className="text-on-surface-variant hover:text-on-surface transition-colors btn-interactive"
          type="button"
          title={isLight ? "Switch to dark mode" : "Switch to light mode"}
          onClick={toggle}
        >
          <span className="material-symbols-outlined text-[20px]">{isLight ? "dark_mode" : "light_mode"}</span>
        </button>

        <div className="flex items-center gap-2 pl-4 border-l border-outline-variant">
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-label-sm font-semibold uppercase text-white"
            style={{ background: "linear-gradient(135deg, var(--color-accent), var(--color-accent-2))" }}
          >
            {(operatorId || "?").slice(0, 2)}
          </div>
          <span className="font-label-xs text-[10px] uppercase text-on-surface-variant hidden lg:inline">
            {operatorId}
          </span>
          <button
            className="text-on-surface-variant hover:text-status-critical transition-colors"
            title="Log out"
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}

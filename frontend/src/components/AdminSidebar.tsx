import { NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { adminLogout, useAdminAuth } from "../lib/useAuth";
import { endpoints } from "../lib/api";

const ADMIN_BLUE = "#2f7dff";

const NAV_ITEMS = [
  { to: "/admin/overview", label: "Cluster Overview", icon: "dashboard" },
  { to: "/admin/create-gpu", label: "Create GPU", icon: "add_box" },
  { to: "/admin/gpu-requests", label: "GPU Requests", icon: "rule", badge: true },
  { to: "/admin/operators", label: "Operators", icon: "group" },
  { to: "/admin/gpu-access", label: "GPU Access", icon: "vpn_key" },
  { to: "/admin/settings", label: "Settings", icon: "tune" },
];

export default function AdminSidebar() {
  const { adminId } = useAdminAuth();
  const navigate = useNavigate();

  const { data } = useQuery({
    queryKey: ["gpu-requests", "pending"],
    queryFn: () => endpoints.gpuRequests({ status: "pending" }),
    refetchInterval: 8000,
  });
  const pendingCount = data?.data?.length ?? 0;

  return (
    <aside className="hidden md:flex flex-col w-60 shrink-0 border-r border-outline-variant bg-surface-container-lowest">
      <div className="h-16 flex items-center gap-2 px-5 border-b border-outline-variant">
        <span className="w-2 h-2 rounded-full glow-pulse" style={{ background: ADMIN_BLUE }} />
        <span className="font-display-lg text-[15px] tracking-[0.15em] uppercase" style={{ color: ADMIN_BLUE }}>
          Admin Console
        </span>
      </div>

      <nav className="flex-1 px-3 py-6 space-y-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `relative flex items-center gap-3 pl-4 pr-3 py-2.5 rounded font-label-sm text-[12px] uppercase tracking-wider transition-all overflow-hidden ${
                isActive
                  ? "bg-surface-container-high border border-outline-variant"
                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
              }`
            }
            style={({ isActive }) => ({
              color: isActive ? ADMIN_BLUE : undefined,
              boxShadow: isActive ? "0 0 18px -6px rgba(47,125,255,0.45)" : undefined,
            })}
          >
            {({ isActive }) => (
              <>
                <span
                  className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full transition-all duration-200"
                  style={{
                    background: isActive ? ADMIN_BLUE : "transparent",
                    boxShadow: isActive ? "0 0 10px 2px rgba(47,125,255,0.55)" : "none",
                  }}
                />
                <span className="material-symbols-outlined text-[19px]">{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {item.badge && pendingCount > 0 && (
                  <span
                    className="font-label-xs text-[9px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1"
                    style={{ background: ADMIN_BLUE, color: "#ffffff" }}
                  >
                    {pendingCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-outline-variant space-y-3">
        <div className="flex items-center gap-2 px-1">
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-label-sm uppercase"
            style={{ background: "rgba(47,125,255,0.15)", color: ADMIN_BLUE }}
          >
            {(adminId ?? "AD").slice(0, 2)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-label-sm text-[11px] text-on-surface uppercase">{adminId ?? "admin"}</p>
            <p className="truncate font-label-xs text-[9px] text-on-surface-variant/60 uppercase">Root Access</p>
          </div>
        </div>
        <button
          onClick={() => {
            adminLogout();
            navigate("/admin/login", { replace: true });
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant hover:text-status-critical hover:bg-surface-container transition-all"
        >
          <span className="material-symbols-outlined text-[16px]">logout</span>
          Logout
        </button>
        <div className="font-label-xs text-[9px] text-on-surface-variant/50 uppercase leading-relaxed">
          ClusterMind AI — v5.0.0
        </div>
      </div>
    </aside>
  );
}

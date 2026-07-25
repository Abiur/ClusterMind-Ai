import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import AdminSidebar from "./AdminSidebar";
import AIAssistant from "./AIAssistant";
import { endpoints } from "../lib/api";

export default function AdminLayout() {
  const location = useLocation();

  // Let the backend know an admin is actively at the console, so operator
  // GPU-add requests can tell whether anyone is around to approve them.
  useEffect(() => {
    endpoints.adminHeartbeat().catch(() => {});
    const t = setInterval(() => {
      endpoints.adminHeartbeat().catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="min-h-screen flex bg-background text-on-background font-body-md admin-theme">
      <div className="fixed inset-0 scanline opacity-[0.08] pointer-events-none z-50" />
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 shrink-0 border-b border-outline-variant flex items-center justify-between px-6 bg-surface-container-lowest/60 backdrop-blur">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" style={{ color: "#2f7dff" }}>
              shield_person
            </span>
            <span className="font-label-sm text-[11px] uppercase tracking-widest text-on-surface-variant">
              Root Cluster Authority
            </span>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6">
          <div key={location.pathname} className="route-fade">
            <Outlet />
          </div>
        </main>
      </div>
      <AIAssistant />
    </div>
  );
}

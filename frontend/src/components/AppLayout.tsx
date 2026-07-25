import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import CommandPalette from "./CommandPalette";
import MobileNavDrawer from "./MobileNavDrawer";
import OnboardingTour from "./OnboardingTour";
import AIAssistant from "./AIAssistant";
import { useGpuAlerts } from "../lib/useGpuAlerts";
import { useLiveSocket } from "../lib/useLiveSocket";

export default function AppLayout() {
  const { alerts } = useGpuAlerts();
  const liveStatus = useLiveSocket();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Global ⌘K / Ctrl+K — works from anywhere in the app, not just the Topbar.
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Close the mobile drawer automatically on route change.
  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex bg-background text-on-background font-body-md">
      <div className="fixed inset-0 scanline opacity-[0.08] pointer-events-none z-50" />
      <Sidebar />
      <MobileNavDrawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          alerts={alerts}
          liveStatus={liveStatus}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />
        <main className="flex-1 overflow-y-auto p-6">
          <div key={location.pathname} className="route-fade">
            <Outlet />
          </div>
        </main>
      </div>
      <OnboardingTour />
      <AIAssistant />
    </div>
  );
}

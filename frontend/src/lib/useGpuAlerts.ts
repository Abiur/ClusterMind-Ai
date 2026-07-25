import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, type GPU } from "./api";
import { getNotificationsEnabled } from "./useNotificationSettings";

export interface AlertItem {
  id: string;
  level: "critical" | "warning" | "healthy";
  title: string;
  description: string;
  createdAt: number;
}

const MAX_ALERTS = 20;

/**
 * Polls GPU fleet status and fires a toast/banner alert whenever a GPU
 * transitions INTO warning or critical state (not on every poll while it
 * stays there). Mounted once at the app-shell level so it fires from any page.
 *
 * Also accumulates a rolling list of recent alerts (`alerts`) so the topbar
 * notification bell can show a dropdown of what actually happened, not just
 * a dot.
 */
export function useGpuAlerts() {
  const prevStatus = useRef<Map<number, GPU["status"]>>(new Map());
  const initialized = useRef(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  const { data } = useQuery({
    queryKey: ["gpu-alerts"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 2000,
  });

  useEffect(() => {
    const gpus = data?.data;
    if (!gpus) return;

    if (!initialized.current) {
      // Don't alert on the very first load — only on live transitions.
      gpus.forEach((g) => prevStatus.current.set(g.id, g.status));
      initialized.current = true;
      return;
    }

    const newAlerts: AlertItem[] = [];

    gpus.forEach((g) => {
      const prev = prevStatus.current.get(g.id);
      if (prev !== g.status) {
        if (g.status === "critical" && prev !== "critical") {
          if (getNotificationsEnabled()) {
            toast.error(`🔴 ${g.name} is CRITICAL`, {
              description: `Failure risk ${g.failure_risk.toFixed(0)}% — temp ${g.temperature.toFixed(0)}°C, usage ${g.usage.toFixed(0)}%`,
              duration: 6000,
            });
          }
          newAlerts.push({
            id: `${g.id}-${Date.now()}`,
            level: "critical",
            title: `${g.name} is CRITICAL`,
            description: `Failure risk ${g.failure_risk.toFixed(0)}% — temp ${g.temperature.toFixed(0)}°C, usage ${g.usage.toFixed(0)}%`,
            createdAt: Date.now(),
          });
        } else if (g.status === "warning" && prev === "healthy") {
          if (getNotificationsEnabled()) {
            toast.warning(`🟡 ${g.name} entered WARNING`, {
              description: `Failure risk ${g.failure_risk.toFixed(0)}% — monitor closely.`,
              duration: 4500,
            });
          }
          newAlerts.push({
            id: `${g.id}-${Date.now()}`,
            level: "warning",
            title: `${g.name} entered WARNING`,
            description: `Failure risk ${g.failure_risk.toFixed(0)}% — monitor closely.`,
            createdAt: Date.now(),
          });
        } else if (g.status === "healthy" && (prev === "critical" || prev === "warning")) {
          if (getNotificationsEnabled()) {
            toast.success(`🟢 ${g.name} recovered to healthy`, { duration: 3500 });
          }
          newAlerts.push({
            id: `${g.id}-${Date.now()}`,
            level: "healthy",
            title: `${g.name} recovered to healthy`,
            description: `Back to nominal operating range.`,
            createdAt: Date.now(),
          });
        }
        prevStatus.current.set(g.id, g.status);
      }
    });

    if (newAlerts.length > 0) {
      setAlerts((prevList) => [...newAlerts.reverse(), ...prevList].slice(0, MAX_ALERTS));
    }
  }, [data]);

  return { alerts };
}

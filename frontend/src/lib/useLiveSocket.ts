import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { WS_BASE_URL } from "./api";

export type LiveStatus = "connecting" | "live" | "offline";

/**
 * Opens a single WebSocket connection to the backend and pushes every
 * incoming snapshot straight into the React Query cache via setQueryData —
 * so the Dashboard, Job Queue, and Decision Logs pages update the instant
 * the server pushes a tick, instead of waiting on their own poll interval.
 *
 * Reconnects automatically with backoff if the connection drops. Mounted
 * once at the app-shell level (see AppLayout).
 */
export function useLiveSocket(): LiveStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const retryRef = useRef(0);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let closedByEffect = false;
    let retryTimer: ReturnType<typeof setTimeout>;

    function connect() {
      setStatus((s) => (s === "live" ? s : "connecting"));
      socket = new WebSocket(`${WS_BASE_URL}/ws`);

      socket.onopen = () => {
        retryRef.current = 0;
        setStatus("live");
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "tick") {
            if (msg.dashboard) queryClient.setQueryData(["dashboard"], { data: msg.dashboard });
            if (msg.jobs) queryClient.setQueryData(["jobs"], { data: msg.jobs });
            if (msg.logs) queryClient.setQueryData(["logs", "all", ""], { data: msg.logs });
            if (msg.dashboard?.gpus) {
              queryClient.setQueryData(["gpu-alerts"], { data: msg.dashboard.gpus });
              queryClient.setQueryData(["gpus"], { data: msg.dashboard.gpus });
              queryClient.setQueryData(["dashboard-stats-topbar"], { data: msg.dashboard });
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (closedByEffect) return;
        setStatus("offline");
        const delay = Math.min(1000 * 2 ** retryRef.current, 10000);
        retryRef.current += 1;
        retryTimer = setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    }

    connect();

    return () => {
      closedByEffect = true;
      clearTimeout(retryTimer);
      socket?.close();
    };
  }, [queryClient]);

  return status;
}

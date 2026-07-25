import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { endpoints } from "../lib/api";
import { Skeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";

const TYPES = ["all", "scheduler", "health", "cost", "explain", "whatif", "cluster", "chaos", "fairshare"];

const TYPE_ICONS: Record<string, string> = {
  scheduler: "schedule",
  health: "monitor_heart",
  cost: "savings",
  explain: "psychology",
  whatif: "science",
  cluster: "dns",
};

function confidenceColor(c: number) {
  if (c >= 80) return "#3ddc84";
  if (c >= 50) return "#e8b954";
  return "#ff6b6b";
}

export default function DecisionLogsPage() {
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["logs", type, q],
    queryFn: () => endpoints.logs({ decision_type: type === "all" ? undefined : type, q: q || undefined }),
    refetchInterval: 3000,
  });

  const logs = data?.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="page-title">Decision Logs</h1>
        <p className="page-subtitle">
          Full timeline of every AI decision across the Scheduler, Health, Cost, and Explain agents.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[220px] card-surface rounded px-3 py-2">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant">search</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search decisions or explanations..."
            className="bg-transparent outline-none font-label-sm text-[12px] w-full placeholder:text-on-surface-variant/50"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {TYPES.map((t) => (
            <button
              key={t}
              onClick={() => setType(t)}
              className={`px-3 py-2 rounded font-label-xs text-[9px] uppercase tracking-wider border transition-colors ${
                type === t
                  ? "bg-surface-container-high border-outline text-primary"
                  : "border-outline-variant text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="card-surface rounded p-5">
        {isLoading && (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        )}
        <ol className="relative border-l border-outline-variant ml-2">
          {logs.map((log) => {
            const color = confidenceColor(log.confidence);
            const icon = TYPE_ICONS[log.decision_type] || "bolt";
            return (
              <li key={log.id} className="mb-6 ml-6">
                <span
                  className="absolute -left-[15px] w-7 h-7 rounded-full flex items-center justify-center border-2"
                  style={{ borderColor: color, background: "#0d0e0f" }}
                >
                  <span className="material-symbols-outlined text-[14px]" style={{ color }}>
                    {icon}
                  </span>
                </span>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant border border-outline-variant px-2 py-0.5 rounded">
                    {log.decision_type}
                  </span>
                  <span className="font-label-xs text-[9px] text-on-surface-variant/50 tabular-nums">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
                <h3 className="font-label-sm text-[12px] text-on-surface">{log.decision}</h3>
                <p className="font-label-xs text-[10px] text-on-surface-variant/80 mt-1 mb-2">{log.explanation}</p>
                <div className="flex items-center gap-2 max-w-xs">
                  <div className="h-1.5 flex-1 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${log.confidence}%`, backgroundColor: color }}
                    />
                  </div>
                  <span className="font-label-xs text-[9px] tabular-nums" style={{ color }}>
                    {log.confidence.toFixed(0)}%
                  </span>
                </div>
              </li>
            );
          })}
          {!isLoading && logs.length === 0 && (
            <EmptyState title="No decisions match this filter" hint="Try a different type filter" compact />
          )}
        </ol>
      </div>
    </div>
  );
}

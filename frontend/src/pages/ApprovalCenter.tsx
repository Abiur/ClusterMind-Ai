import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints } from "../lib/api";
import { useAuth } from "../lib/useAuth";
import StatCard from "../components/StatCard";
import { StatCardSkeleton, Skeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";

const AGENTS = ["all", "scheduler", "health", "optimization", "cost"];

const AGENT_ICONS: Record<string, string> = {
  scheduler: "schedule",
  health: "monitor_heart",
  optimization: "savings",
  cost: "savings",
};

function confidenceColor(c: number) {
  if (c >= 80) return "#3ddc84";
  if (c >= 50) return "#e8b954";
  return "#ff6b6b";
}

export default function ApprovalCenter() {
  const queryClient = useQueryClient();
  const { operatorId } = useAuth();
  const reviewer = operatorId || "OPERATOR-01";
  const [agent, setAgent] = useState("all");
  const [pendingAction, setPendingAction] = useState<{ id: number; type: "approve" | "reject" } | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const toggleExpanded = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const { data: pendingData, isLoading: pendingLoading } = useQuery({
    queryKey: ["approval-pending", agent],
    queryFn: () => endpoints.pendingApprovals(agent === "all" ? undefined : agent),
    refetchInterval: 4000,
  });

  const { data: rateData, isLoading: rateLoading } = useQuery({
    queryKey: ["agreement-rate"],
    queryFn: () => endpoints.agreementRate(),
    refetchInterval: 4000,
  });

  const approve = useMutation({
    mutationFn: (id: number) => {
      setPendingAction({ id, type: "approve" });
      return endpoints.approveDecision(id, reviewer);
    },
    onSuccess: () => {
      toast.success("Decision approved — AI suggestion accepted.");
      queryClient.invalidateQueries({ queryKey: ["approval-pending"] });
      queryClient.invalidateQueries({ queryKey: ["agreement-rate"] });
      queryClient.invalidateQueries({ queryKey: ["logs"] });
    },
    onError: () => toast.error("Couldn't approve this decision. Try again."),
    onSettled: () => setPendingAction(null),
  });

  const reject = useMutation({
    mutationFn: (id: number) => {
      setPendingAction({ id, type: "reject" });
      return endpoints.rejectDecision(id, reviewer);
    },
    onSuccess: () => {
      toast.success("Decision rejected — feedback recorded.");
      queryClient.invalidateQueries({ queryKey: ["approval-pending"] });
      queryClient.invalidateQueries({ queryKey: ["agreement-rate"] });
      queryClient.invalidateQueries({ queryKey: ["logs"] });
    },
    onError: () => toast.error("Couldn't reject this decision. Try again."),
    onSettled: () => setPendingAction(null),
  });

  const items = pendingData?.data ?? [];
  const rate = rateData?.data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="page-title">Decision Confidence and Human Handover</h1>
        <p className="page-subtitle">
          Approval Center — review low-confidence AI decisions from the Scheduler, Health, and
          Cost agents, and track how often your team agrees with the AI. Every decision below the
          80% auto-execute threshold is automatically handed over to a human reviewer here.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {rateLoading ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : (
          <>
            <StatCard
              label="AI-Human Agreement Rate"
              value={`${(rate?.agreement_rate ?? 0).toFixed(1)}%`}
              icon="handshake"
              accent="brand"
            />
            <StatCard label="Accepted" value={rate?.accepted ?? 0} icon="thumb_up" accent="healthy" />
            <StatCard label="Rejected" value={rate?.rejected ?? 0} icon="thumb_down" accent="critical" />
            <StatCard label="Pending Review" value={rate?.pending ?? items.length} icon="pending_actions" accent="warning" />
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {AGENTS.map((a) => (
          <button
            key={a}
            onClick={() => setAgent(a)}
            className={`px-3 py-2 rounded font-label-xs text-[9px] uppercase tracking-wider border transition-colors ${
              agent === a
                ? "bg-surface-container-high border-outline text-primary"
                : "border-outline-variant text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {a}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        {pendingLoading &&
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded" />)}

        {!pendingLoading && items.length === 0 && (
          <div className="card-surface rounded p-5">
            <EmptyState
              icon="fact_check"
              title="No pending decisions — queue is clear"
              hint="Low-confidence AI decisions will appear here for review"
            />
          </div>
        )}

        {items.map((item) => {
          const color = confidenceColor(item.confidence);
          const icon = AGENT_ICONS[item.agent || ""] || "bolt";
          const isApproving = pendingAction?.id === item.id && pendingAction.type === "approve" && approve.isPending;
          const isRejecting = pendingAction?.id === item.id && pendingAction.type === "reject" && reject.isPending;
          const isBusy = isApproving || isRejecting;

          return (
            <div key={item.id} className="card-surface rounded p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-full flex items-center justify-center border-2 shrink-0"
                    style={{ borderColor: color, background: "#0d0e0f" }}
                  >
                    <span className="material-symbols-outlined text-[16px]" style={{ color }}>
                      {icon}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      {item.agent && (
                        <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant border border-outline-variant px-2 py-0.5 rounded">
                          {item.agent}
                        </span>
                      )}
                      <span className="font-label-xs text-[9px] text-on-surface-variant/50 tabular-nums">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                    <h3 className="font-label-sm text-[13px] text-on-surface break-words">{item.action}</h3>
                    <p className="font-label-xs text-[10px] text-on-surface-variant/80 mt-1 break-words">
                      {item.reason}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-24 h-1.5 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${item.confidence}%`, backgroundColor: color }}
                    />
                  </div>
                  <span className="font-label-xs text-[10px] tabular-nums w-9 text-right" style={{ color }}>
                    {item.confidence.toFixed(0)}%
                  </span>
                </div>
              </div>

              {item.choices && item.choices.length > 0 && (
                <div className="border-t border-outline-variant pt-3">
                  <button
                    onClick={() => toggleExpanded(item.id)}
                    className="flex items-center gap-1.5 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors"
                  >
                    <span
                      className="material-symbols-outlined text-[15px] transition-transform"
                      style={{ transform: expanded.has(item.id) ? "rotate(90deg)" : "rotate(0deg)" }}
                    >
                      chevron_right
                    </span>
                    Alternatives considered ({item.choices.length})
                  </button>

                  {expanded.has(item.id) && (
                    <div className="flex flex-col gap-2 mt-3">
                      {item.choices.map((choice, idx) => (
                        <div
                          key={idx}
                          className={`rounded p-3 border ${
                            choice.selected
                              ? "border-primary/40 bg-primary/5"
                              : "border-outline-variant bg-surface-container-high/40"
                          }`}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-label-xs text-[11px] text-on-surface break-words">
                              {choice.label}
                            </span>
                            {choice.selected && (
                              <span className="font-label-xs text-[8px] uppercase tracking-wider text-primary border border-primary/40 px-1.5 py-0.5 rounded">
                                Selected
                              </span>
                            )}
                          </div>
                          {choice.detail && (
                            <p className="font-label-xs text-[10px] text-on-surface-variant/80 mt-1 break-words">
                              {choice.detail}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 justify-end">
                <button
                  onClick={() => reject.mutate(item.id)}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded font-label-xs text-[10px] uppercase tracking-wider border border-[#ff6b6b]/40 text-[#ff6b6b] hover:bg-[#ff6b6b]/10 transition-colors btn-interactive disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]">close</span>
                  {isRejecting ? "Rejecting..." : "Reject"}
                </button>
                <button
                  onClick={() => approve.mutate(item.id)}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded font-label-xs text-[10px] uppercase tracking-wider bg-primary text-on-primary hover:opacity-90 transition-all btn-interactive disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[15px]">check</span>
                  {isApproving ? "Approving..." : "Approve"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

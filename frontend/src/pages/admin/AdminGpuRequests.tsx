import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { endpoints } from "../../lib/api";
import { useAdminAuth } from "../../lib/useAuth";
import EmptyState from "../../components/EmptyState";
import { RowSkeleton } from "../../components/Skeleton";
import { playSuccessSound, playErrorSound, playWarningSound } from "../../lib/useSoundEffects";

const BLUE = "#2f7dff";

const STATUS_STYLE: Record<string, { bg: string; text: string; label: string }> = {
  pending: { bg: "rgba(255,182,72,0.15)", text: "#c9861a", label: "Pending" },
  approved: { bg: "rgba(61,220,132,0.15)", text: "#1f9d5c", label: "Approved" },
  rejected: { bg: "rgba(255,91,127,0.15)", text: "#d63b62", label: "Rejected" },
};

export default function AdminGpuRequests() {
  const { adminId } = useAdminAuth();
  const queryClient = useQueryClient();
  const [reasonDrafts, setReasonDrafts] = useState<Record<number, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ["gpu-requests", "all"],
    queryFn: () => endpoints.gpuRequests(),
    refetchInterval: 4000,
  });
  const requests = data?.data ?? [];
  const pending = requests.filter((r) => r.status === "pending");
  const history = requests.filter((r) => r.status !== "pending");

  const approve = useMutation({
    mutationFn: (id: number) => endpoints.approveGpuRequest(id, adminId ?? "admin", reasonDrafts[id]),
    onSuccess: (res) => {
      toast.success(`Approved — ${res.data.model_name} added to ${res.data.cluster}.`);
      playSuccessSound();
      queryClient.invalidateQueries({ queryKey: ["gpu-requests"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || "Failed to approve request.");
      playErrorSound();
    },
  });

  const reject = useMutation({
    mutationFn: (id: number) => endpoints.rejectGpuRequest(id, adminId ?? "admin", reasonDrafts[id]),
    onSuccess: () => {
      toast.success("Request rejected.");
      playWarningSound();
      queryClient.invalidateQueries({ queryKey: ["gpu-requests"] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || "Failed to reject request.");
      playErrorSound();
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="page-title" style={{ color: BLUE }}>GPU Add Requests</h1>
        <p className="page-subtitle">
          Operators request new GPU nodes here — nothing is added to the cluster until you approve it.
        </p>
      </div>

      <div
        className="rounded-2xl p-5 border"
        style={{
          background: "linear-gradient(135deg, rgba(47,125,255,0.06), rgba(124,107,255,0.04))",
          borderColor: "rgba(47,125,255,0.18)",
          backdropFilter: "blur(12px)",
        }}
      >
        <h2 className="section-title mb-4 flex items-center gap-2" style={{ color: BLUE }}>
          <span className="material-symbols-outlined text-[18px]">pending_actions</span>
          Pending Approval ({pending.length})
        </h2>

        {isLoading && (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-16 rounded-xl bg-surface-container animate-pulse" />
            ))}
          </div>
        )}

        {!isLoading && pending.length === 0 && (
          <EmptyState title="No pending requests" hint="New operator GPU requests will show up here" compact />
        )}

        <div className="flex flex-col gap-3">
          {pending.map((req) => (
            <div
              key={req.id}
              className="rounded-xl p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between"
              style={{
                background: "rgba(255,255,255,0.7)",
                border: "1px solid rgba(47,125,255,0.15)",
                boxShadow: "0 6px 20px -10px rgba(47,125,255,0.25)",
              }}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-label-sm text-[13px] font-bold text-on-surface">{req.model_name}</span>
                  <span
                    className="font-label-xs text-[9px] uppercase px-2 py-0.5 rounded-full"
                    style={{ background: STATUS_STYLE.pending.bg, color: STATUS_STYLE.pending.text }}
                  >
                    Pending
                  </span>
                  {!req.admin_online_at_request && (
                    <span className="font-label-xs text-[9px] uppercase px-2 py-0.5 rounded-full bg-status-critical/10 text-status-critical">
                      Filed while no admin was online
                    </span>
                  )}
                </div>
                <p className="font-label-xs text-[10px] text-on-surface-variant mt-1">
                  Requested by <b>{req.requested_by}</b> · {req.cluster} · {req.memory_total.toFixed(0)}GB VRAM ·{" "}
                  {new Date(req.created_at).toLocaleString()}
                </p>
                {req.note && <p className="font-label-xs text-[10px] text-on-surface-variant/70 mt-1 italic">"{req.note}"</p>}
                <input
                  value={reasonDrafts[req.id] ?? ""}
                  onChange={(e) => setReasonDrafts((d) => ({ ...d, [req.id]: e.target.value }))}
                  placeholder="Optional note to operator..."
                  className="mt-2 w-full bg-surface-container border border-outline-variant rounded px-3 py-1.5 font-label-xs text-[11px] outline-none focus:border-primary text-on-surface"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => approve.mutate(req.id)}
                  disabled={approve.isPending || reject.isPending}
                  className="px-4 py-2 rounded-lg font-label-xs text-[11px] uppercase tracking-wider font-bold text-white flex items-center gap-1.5 hover:brightness-110 transition-all disabled:opacity-50"
                  style={{ background: "linear-gradient(135deg, #2f7dff, #5b9bff)" }}
                >
                  <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  Approve
                </button>
                <button
                  onClick={() => reject.mutate(req.id)}
                  disabled={approve.isPending || reject.isPending}
                  className="px-4 py-2 rounded-lg font-label-xs text-[11px] uppercase tracking-wider font-bold border border-status-critical/40 text-status-critical hover:bg-status-critical/10 transition-all disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card-surface rounded-2xl overflow-x-auto">
        <div className="p-5 pb-0">
          <h2 className="section-title">Request History</h2>
        </div>
        <table className="w-full text-left mt-3">
          <thead>
            <tr className="border-b border-outline-variant">
              {["GPU", "Requested By", "Status", "Reviewed By", "Reviewed At"].map((h) => (
                <th key={h} className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 3 }).map((_, i) => <RowSkeleton key={i} cols={5} />)}
            {history.map((r) => {
              const s = STATUS_STYLE[r.status];
              return (
                <tr key={r.id} className="border-b border-outline-variant/50">
                  <td className="px-4 py-3 font-label-sm text-[12px] text-on-surface">
                    {r.model_name} <span className="text-on-surface-variant/60">({r.memory_total.toFixed(0)}GB)</span>
                  </td>
                  <td className="px-4 py-3 font-label-xs text-[11px] text-on-surface-variant">{r.requested_by}</td>
                  <td className="px-4 py-3">
                    <span className="font-label-xs text-[9px] uppercase px-2 py-0.5 rounded-full" style={{ background: s.bg, color: s.text }}>
                      {s.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-label-xs text-[11px] text-on-surface-variant">{r.reviewed_by ?? "—"}</td>
                  <td className="px-4 py-3 font-label-xs text-[10px] text-on-surface-variant/60">
                    {r.reviewed_at ? new Date(r.reviewed_at).toLocaleString() : "—"}
                  </td>
                </tr>
              );
            })}
            {!isLoading && history.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4">
                  <EmptyState title="No reviewed requests yet" compact />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

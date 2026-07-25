import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints } from "../lib/api";
import MiniLineChart from "../components/MiniLineChart";
import StatCard from "../components/StatCard";
import { RowSkeleton } from "../components/Skeleton";
import EmptyState from "../components/EmptyState";
import ROICalculator from "../components/ROICalculator";

export default function OptimizationPage() {
  const queryClient = useQueryClient();

  const { data: optData, isLoading } = useQuery({
    queryKey: ["optimizations"],
    queryFn: () => endpoints.optimizations(),
    refetchInterval: 3000,
  });

  const { data: gpuData } = useQuery({
    queryKey: ["gpus"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 2000,
  });

  const runOptimize = useMutation({
    mutationFn: () => endpoints.optimize(),
    onSuccess: () => {
      toast.success("Cost Agent re-scanned the fleet for idle GPUs.");
      queryClient.invalidateQueries({ queryKey: ["optimizations"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const optimizations = optData?.data ?? [];
  const gpus = gpuData?.data ?? [];
  const idleGpus = gpus.filter((g) => g.is_idle);
  const totalSavings = optimizations.reduce((sum, o) => sum + o.estimated_saving, 0);

  const savingsSeries = [...optimizations].reverse().map((o) => o.estimated_saving);
  const savingsLabels = [...optimizations].reverse().map((o) => new Date(o.created_at).toLocaleTimeString());

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Cost Optimization</h1>
          <p className="page-subtitle">
            Cost Agent — detects idle GPUs (usage below 5% for over a minute) and recommends shutdown.
          </p>
        </div>
        <button
          onClick={() => runOptimize.mutate()}
          disabled={runOptimize.isPending}
          className="bg-primary text-on-primary font-label-sm font-bold px-4 py-2.5 rounded uppercase tracking-wider text-[11px] flex items-center gap-2 hover:opacity-90 transition-all btn-interactive disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[16px]">savings</span>
          {runOptimize.isPending ? "Scanning..." : "Run Optimization"}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <StatCard label="Idle GPUs" value={idleGpus.length} icon="pause_circle" />
        <StatCard label="Total Estimated Savings" value={`৳${totalSavings.toLocaleString("en-US", { maximumFractionDigits: 0 })}`} icon="savings" />
        <StatCard label="Shutdown Recommendations" value={optimizations.filter((o) => o.estimated_saving > 0).length} icon="power_settings_new" />
      </div>

      <ROICalculator />

      <div className="card-surface rounded p-5">
        <h2 className="section-title mb-4">
          Savings History
        </h2>
        {savingsSeries.length > 0 ? (
          <MiniLineChart labels={savingsLabels} series={[{ label: "Savings", data: savingsSeries, color: "#3ddc84" }]} />
        ) : (
          <p className="font-label-xs text-[10px] text-on-surface-variant/50">Run optimization to build savings history.</p>
        )}
      </div>

      <div className="card-surface rounded overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-outline-variant">
              {["GPU", "Estimated Saving", "Recommendation", "Timestamp"].map((h) => (
                <th key={h} className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 4 }).map((_, i) => <RowSkeleton key={i} cols={4} />)}
            {optimizations.map((o) => (
              <tr key={o.id} className="border-b border-outline-variant/50 hover:bg-surface-container transition-colors">
                <td className="px-4 py-3 font-label-sm text-[12px] text-on-surface">GPU #{o.gpu_id}</td>
                <td className="px-4 py-3 font-label-sm text-[12px] tabular-nums font-semibold" style={{ color: o.estimated_saving > 0 ? "#3ddc84" : undefined }}>
                  {o.estimated_saving > 0 ? `৳${o.estimated_saving.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "—"}
                </td>
                <td className="px-4 py-3 font-label-xs text-[10px] text-on-surface-variant/80 max-w-md">
                  {o.recommendation}
                </td>
                <td className="px-4 py-3 font-label-xs text-[10px] text-on-surface-variant/60 tabular-nums">
                  {new Date(o.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isLoading && optimizations.length === 0 && (
          <EmptyState title="No optimization runs yet" hint='Click "Run Optimization" to scan the fleet' compact />
        )}
      </div>
    </div>
  );
}

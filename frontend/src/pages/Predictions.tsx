import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints } from "../lib/api";
import { RowSkeleton } from "../components/Skeleton";

function riskColor(risk: number) {
  if (risk >= 80) return "text-[#ff6b6b]";
  if (risk >= 40) return "text-[#e8b954]";
  return "text-[#3ddc84]";
}

export default function PredictionsPage() {
  const queryClient = useQueryClient();

  const { data: gpuData } = useQuery({
    queryKey: ["gpus"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 2000,
  });

  const { data: predData, isLoading } = useQuery({
    queryKey: ["predictions"],
    queryFn: () => endpoints.predictions(),
    refetchInterval: 3000,
  });

  const runPrediction = useMutation({
    mutationFn: () => endpoints.predict(),
    onSuccess: () => {
      toast.success("Health Agent re-ran failure predictions for all GPUs.");
      queryClient.invalidateQueries({ queryKey: ["predictions"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const gpus = gpuData?.data ?? [];
  const predictions = predData?.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Failure Prediction</h1>
          <p className="page-subtitle">
            Rule-based Health Agent — thermal and load risk assessment per GPU.
          </p>
        </div>
        <button
          onClick={() => runPrediction.mutate()}
          disabled={runPrediction.isPending}
          className="bg-primary text-on-primary font-label-sm font-bold px-4 py-2.5 rounded uppercase tracking-wider text-[11px] flex items-center gap-2 hover:opacity-90 transition-all btn-interactive disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          {runPrediction.isPending ? "Running..." : "Run Prediction"}
        </button>
      </div>

      <div className="card-surface rounded overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-outline-variant">
              {["GPU", "Probability", "Temperature", "Usage", "Status", "Recommendation"].map((h) => (
                <th key={h} className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 4 }).map((_, i) => <RowSkeleton key={i} cols={6} />)}
            {gpus.map((gpu) => (
              <tr key={gpu.id} className="border-b border-outline-variant/50 hover:bg-surface-container transition-colors">
                <td className="px-4 py-3 font-label-sm text-[12px] text-on-surface">{gpu.name}</td>
                <td className={`px-4 py-3 font-label-sm text-[12px] tabular-nums ${riskColor(gpu.failure_risk)}`}>
                  {gpu.failure_risk.toFixed(0)}%
                </td>
                <td className="px-4 py-3 font-label-xs text-[11px] text-on-surface-variant tabular-nums">
                  {gpu.temperature.toFixed(0)}°C
                </td>
                <td className="px-4 py-3 font-label-xs text-[11px] text-on-surface-variant tabular-nums">
                  {gpu.usage.toFixed(0)}%
                </td>
                <td className="px-4 py-3">
                  <span className={`font-label-xs text-[9px] uppercase ${riskColor(gpu.failure_risk)}`}>
                    {gpu.status}
                  </span>
                </td>
                <td className="px-4 py-3 font-label-xs text-[10px] text-on-surface-variant/70 max-w-xs">
                  {predictions.find((p) => p.gpu_id === gpu.id)?.reason ?? "Not yet assessed."}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card-surface rounded p-5">
        <h2 className="section-title mb-3">
          Prediction History
        </h2>
        <ul className="space-y-2 max-h-80 overflow-y-auto">
          {predictions.map((p) => (
            <li key={p.id} className="font-label-xs text-[10px] text-on-surface-variant border-b border-outline-variant/40 pb-2 flex justify-between gap-4">
              <span>
                GPU #{p.gpu_id} — {p.reason}
              </span>
              <span className={`shrink-0 ${riskColor(p.failure_probability)}`}>{p.failure_probability.toFixed(0)}%</span>
            </li>
          ))}
          {predictions.length === 0 && (
            <li className="font-label-xs text-[10px] text-on-surface-variant/50">No prediction history yet.</li>
          )}
        </ul>
      </div>
    </div>
  );
}

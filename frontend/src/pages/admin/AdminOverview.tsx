import { useQuery } from "@tanstack/react-query";
import { endpoints, type GPU, type ClusterStat } from "../../lib/api";
import StatCard from "../../components/StatCard";
import StatusBadge from "../../components/StatusBadge";
import { Skeleton } from "../../components/Skeleton";

export default function AdminOverview() {
  const { data: gpus, isLoading: gpusLoading } = useQuery({
    queryKey: ["admin-gpus"],
    queryFn: () => endpoints.gpus().then((r) => r.data),
    refetchInterval: 5000,
  });

  const { data: clusters, isLoading: clustersLoading } = useQuery({
    queryKey: ["admin-clusters"],
    queryFn: () => endpoints.clusters().then((r) => r.data),
    refetchInterval: 5000,
  });

  const gpuList: GPU[] = gpus ?? [];
  const clusterList: ClusterStat[] = clusters ?? [];

  const running = gpuList.filter((g) => !g.is_idle).length;
  const avgUtil = gpuList.length
    ? Math.round(gpuList.reduce((s, g) => s + g.usage, 0) / gpuList.length)
    : 0;
  const totalPower = (gpuList.reduce((s, g) => s + g.power, 0) / 1000).toFixed(1);
  const totalMem = gpuList.reduce((s, g) => s + g.memory_total, 0);
  const usedMem = gpuList.reduce((s, g) => s + g.memory_used, 0);

  return (
    <div>
      <div className="mb-6">
        <h1 className="page-title">Cluster Overview</h1>
        <p className="page-subtitle">Live fleet telemetry across all clusters — root visibility.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Active GPUs" value={`${running}/${gpuList.length}`} icon="memory" hint="Running vs total" />
        <StatCard label="Avg Utilization" value={avgUtil} suffix="%" icon="speed" hint="Across fleet" />
        <StatCard label="VRAM In Use" value={`${usedMem}/${totalMem}`} icon="dns" hint="GB allocated" />
        <StatCard label="Power Draw" value={totalPower} suffix=" kW" icon="bolt" hint="Real-time" />
      </div>

      <div className="mb-8">
        <h2 className="section-title mb-3">Clusters</h2>
        {clustersLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 rounded" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {clusterList.map((c) => (
              <div key={c.cluster} className="card-surface rounded p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-label-sm text-[13px] uppercase tracking-wider text-primary">{c.cluster}</span>
                  <span className="font-label-xs text-[10px] text-on-surface-variant">
                    {c.healthy_gpus}/{c.total_gpus} healthy
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden mb-3">
                  <div
                    className="h-full bg-primary rounded-full transition-all"
                    style={{ width: `${c.total_gpus ? (c.healthy_gpus / c.total_gpus) * 100 : 0}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <p className="font-label-sm text-[13px] text-on-surface">{c.average_temperature.toFixed(0)}°C</p>
                    <p className="font-label-xs text-[8px] text-on-surface-variant/60 uppercase">Temp</p>
                  </div>
                  <div>
                    <p className="font-label-sm text-[13px] text-on-surface">{c.average_usage.toFixed(0)}%</p>
                    <p className="font-label-xs text-[8px] text-on-surface-variant/60 uppercase">Usage</p>
                  </div>
                  <div>
                    <p className="font-label-sm text-[13px] text-on-surface">{c.total_queue}</p>
                    <p className="font-label-xs text-[8px] text-on-surface-variant/60 uppercase">Queue</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="section-title mb-3">GPU Fleet</h2>
        {gpusLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-40 rounded" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {gpuList.map((gpu) => (
              <div key={gpu.id} className="card-surface rounded p-5">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="font-label-sm text-[13px] text-primary">{gpu.name}</p>
                    <p className="font-label-xs text-[9px] text-on-surface-variant/60 uppercase">{gpu.cluster}</p>
                  </div>
                  <StatusBadge status={gpu.status} />
                </div>
                <div className="mb-3">
                  <div className="flex items-center justify-between font-label-xs text-[9px] text-on-surface-variant mb-1">
                    <span>Utilization</span>
                    <span>{gpu.usage}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${gpu.usage}%` }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-surface-container-high rounded py-1.5">
                    <p className="font-label-sm text-[11px] text-on-surface">{gpu.temperature}°C</p>
                  </div>
                  <div className="bg-surface-container-high rounded py-1.5">
                    <p className="font-label-sm text-[11px] text-on-surface">{gpu.power}W</p>
                  </div>
                  <div className="bg-surface-container-high rounded py-1.5">
                    <p className="font-label-sm text-[11px] text-on-surface">
                      {gpu.memory_used}/{gpu.memory_total}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import type { GPU } from "../lib/api";
import EmptyState from "./EmptyState";

interface GpuHeatmapProps {
  gpus: GPU[];
  onSelect?: (gpu: GPU) => void;
}

// Blue (cold) -> green -> amber -> red (hot), interpolated on temperature 35-100C
function tempColor(temp: number): string {
  const t = Math.min(1, Math.max(0, (temp - 35) / (100 - 35)));
  const stops: [number, [number, number, number]][] = [
    [0, [56, 130, 246]], // cold blue
    [0.4, [61, 220, 132]], // healthy green
    [0.7, [232, 185, 84]], // warning amber
    [1, [255, 107, 107]], // critical red
  ];
  let lo = stops[0];
  let hi = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i][0] && t <= stops[i + 1][0]) {
      lo = stops[i];
      hi = stops[i + 1];
      break;
    }
  }
  const span = hi[0] - lo[0] || 1;
  const localT = (t - lo[0]) / span;
  const r = Math.round(lo[1][0] + (hi[1][0] - lo[1][0]) * localT);
  const g = Math.round(lo[1][1] + (hi[1][1] - lo[1][1]) * localT);
  const b = Math.round(lo[1][2] + (hi[1][2] - lo[1][2]) * localT);
  return `rgb(${r},${g},${b})`;
}

export default function GpuHeatmap({ gpus, onSelect }: GpuHeatmapProps) {
  if (gpus.length === 0) {
    return <EmptyState title="No GPUs in this view yet" hint="Add a node or change your filter" compact />;
  }

  return (
    <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-2">
      {gpus.map((gpu) => {
        const color = tempColor(gpu.temperature);
        return (
          <button
            key={gpu.id}
            onClick={() => onSelect?.(gpu)}
            className="heatmap-cell rounded p-2 flex flex-col items-center justify-center gap-1 border border-outline-variant text-left"
            style={{ backgroundColor: `${color}26`, boxShadow: `inset 0 0 0 1px ${color}55` }}
            title={`${gpu.name} — ${gpu.temperature.toFixed(0)}°C, ${gpu.usage.toFixed(0)}% usage`}
          >
            <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: color }} />
            <span className="font-label-xs text-[8px] text-on-surface-variant tabular-nums truncate w-full text-center">
              GPU-{String(gpu.id).padStart(2, "0")}
            </span>
            <span className="font-label-xs text-[9px] tabular-nums" style={{ color }}>
              {gpu.temperature.toFixed(0)}°C
            </span>
          </button>
        );
      })}
    </div>
  );
}

import type { Weights } from "../lib/api";

interface WeightSlidersProps {
  weights: Weights;
  onChange: (key: keyof Weights, value: number) => void;
}

const FACTORS: { key: keyof Weights; label: string; max: number; hint: string }[] = [
  { key: "temperature", label: "Temperature", max: 3, hint: "°C impact on score" },
  { key: "usage", label: "Usage", max: 3, hint: "Utilization % impact" },
  { key: "memory", label: "Memory Pressure", max: 3, hint: "Memory-used % impact" },
  { key: "queue", label: "Queue Length", max: 10, hint: "Jobs waiting impact" },
  { key: "risk", label: "Failure Risk", max: 3, hint: "Health Agent risk impact" },
];

export default function WeightSliders({ weights, onChange }: WeightSlidersProps) {
  return (
    <div className="flex flex-col gap-5">
      {FACTORS.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                {f.label}
              </span>
              <span className="font-label-xs text-[8px] text-on-surface-variant/50">{f.hint}</span>
            </div>
            <span className="font-label-sm text-[12px] text-primary tabular-nums">{weights[f.key].toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0}
            max={f.max}
            step={0.1}
            value={weights[f.key]}
            onChange={(e) => onChange(f.key, Number(e.target.value))}
            className="w-full accent-white h-1.5"
          />
        </div>
      ))}
    </div>
  );
}

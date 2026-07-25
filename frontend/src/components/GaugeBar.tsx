interface GaugeBarProps {
  label: string;
  value: number;
  max?: number;
  suffix?: string;
  danger?: number;
}

export default function GaugeBar({ label, value, max = 100, suffix = "%", danger = 85 }: GaugeBarProps) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  const color = value >= danger ? "bg-[#ff6b6b]" : pct > 65 ? "bg-[#e8b954]" : "bg-[#27d0ff]";

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant">{label}</span>
        <span className="font-label-sm text-[11px] text-on-surface tabular-nums">
          {value.toFixed(0)}
          {suffix}
        </span>
      </div>
      <div className="h-1.5 w-full bg-surface-container-high rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

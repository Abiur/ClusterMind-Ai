interface RadialGaugeProps {
  label: string;
  value: number;
  max?: number;
  suffix?: string;
  danger?: number;
  warn?: number;
  size?: number;
}

export default function RadialGauge({
  label,
  value,
  max = 100,
  suffix = "%",
  danger = 90,
  warn = 65,
  size = 92,
}: RadialGaugeProps) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  const color = value >= danger ? "#ff6b6b" : value >= warn ? "#e8b954" : "#3ddc84";

  const radius = (size - 12) / 2;
  const circumference = 2 * Math.PI * radius;
  // 270-degree sweep gauge, starting at -135deg
  const sweep = 0.75;
  const dash = circumference * sweep;
  const offset = dash - (pct / 100) * dash;
  const center = size / 2;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-[135deg]">
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#292a2a"
            strokeWidth={6}
            strokeDasharray={`${dash} ${circumference}`}
            strokeLinecap="round"
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={6}
            strokeDasharray={`${dash} ${circumference}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 0.6s ease, stroke 0.6s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-label-sm text-[13px] tabular-nums" style={{ color }}>
            {value.toFixed(0)}
            <span className="text-[9px]">{suffix}</span>
          </span>
        </div>
      </div>
      <span className="font-label-xs text-[8px] uppercase tracking-wider text-on-surface-variant">{label}</span>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import CountUp from "./CountUp";

interface StatCardProps {
  label: string;
  value: string | number;
  icon: string;
  hint?: string;
  accent?: "default" | "warning" | "critical" | "healthy" | "brand";
  decimals?: number;
  prefix?: string;
  suffix?: string;
}

export default function StatCard({
  label,
  value,
  icon,
  hint,
  accent = "default",
  decimals = 0,
  prefix = "",
  suffix = "",
}: StatCardProps) {
  const [flash, setFlash] = useState(false);
  const prevValue = useRef(value);

  useEffect(() => {
    if (prevValue.current !== value) {
      setFlash(true);
      prevValue.current = value;
      const t = setTimeout(() => setFlash(false), 600);
      return () => clearTimeout(t);
    }
  }, [value]);

  const accentColor =
    accent === "critical"
      ? "text-status-critical"
      : accent === "warning"
      ? "text-status-warning"
      : accent === "healthy"
      ? "text-status-healthy"
      : accent === "brand"
      ? "accent-text"
      : "text-primary";

  const iconColor = accent === "brand" ? "accent-icon" : accentColor;

  return (
    <div className="card-surface rounded p-5 flex flex-col gap-3 transition-colors">
      <div className="flex items-center justify-between">
        <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">{label}</span>
        <span className={`material-symbols-outlined text-[18px] ${iconColor}`}>{icon}</span>
      </div>
      <div className={`font-display-lg text-[28px] leading-none ${accentColor} ${flash ? "value-flash" : ""}`}>
        {typeof value === "number" ? (
          <CountUp value={value} decimals={decimals} prefix={prefix} suffix={suffix} />
        ) : (
          value
        )}
      </div>
      {hint && <span className="font-label-xs text-[9px] uppercase text-on-surface-variant/60">{hint}</span>}
    </div>
  );
}

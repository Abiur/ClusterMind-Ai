interface SparklineProps {
  data: number[];
  height?: number;
  width?: number;
  color?: string;
}

/** Tiny inline trend line (no axes/labels) — shows whether a metric is
 * rising or falling over the recent window, without needing a full chart. */
export default function Sparkline({ data, height = 40, width = 100, color = "#c4c7c8" }: SparklineProps) {
  if (data.length < 2) {
    return <div style={{ height, width }} className="flex items-center justify-center">
      <span className="font-label-xs text-[8px] text-on-surface-variant/40 uppercase">no trend</span>
    </div>;
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const stepX = width / (data.length - 1);

  const points = data.map((v, i) => {
    const x = i * stepX;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const trendUp = data[data.length - 1] >= data[0];
  const lineColor = trendUp ? "var(--color-status-warning)" : color;

  const areaPath = `M0,${height} L${points.join(" L")} L${width},${height} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={`spark-grad-${color.replace(/[^a-zA-Z0-9]/g, "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={lineColor} stopOpacity="0.35" />
          <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#spark-grad-${color.replace(/[^a-zA-Z0-9]/g, "")})`} stroke="none" />
      <polyline points={points.join(" ")} fill="none" stroke={lineColor} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={points[points.length - 1].split(",")[0]}
        cy={points[points.length - 1].split(",")[1]}
        r="2"
        fill={lineColor}
      />
    </svg>
  );
}

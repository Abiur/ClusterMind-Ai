import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { useTheme } from "../lib/useTheme";

interface GradientAreaChartProps {
  data: { label: string; value: number }[];
  height?: number;
  unit?: string;
  dangerAt?: number;
  warnAt?: number;
  gradientId: string;
}

export default function GradientAreaChart({
  data,
  height = 220,
  unit = "",
  dangerAt = 90,
  warnAt = 65,
  gradientId,
}: GradientAreaChartProps) {
  const { isLight } = useTheme();
  const latest = data.length ? data[data.length - 1].value : 0;

  // Colorful multi-stop palette — vivid on both dark and light backgrounds.
  const strokeColor = latest >= dangerAt ? "#ff5b7f" : latest >= warnAt ? "#ffb648" : "#27d0ff";
  const gridColor = isLight ? "#dcdcdf" : "#242627";
  const axisTickColor = isLight ? "#55575c" : "#9a9d9e";
  const axisLineColor = isLight ? "#c9c9cc" : "#3a3c3d";
  const tooltipBg = isLight ? "#ffffff" : "#1b1c1c";
  const tooltipBorder = isLight ? "#dcdcdf" : "#444748";
  const tooltipText = isLight ? "#17181a" : "#e3e2e2";

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ff5b7f" stopOpacity={0.55} />
              <stop offset="35%" stopColor="#ff9f4a" stopOpacity={0.45} />
              <stop offset="65%" stopColor="#ffd23f" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#27d0ff" stopOpacity={0.18} />
            </linearGradient>
            <linearGradient id={`${gradientId}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#27d0ff" />
              <stop offset="50%" stopColor="#7c6bff" />
              <stop offset="100%" stopColor="#ff5b7f" />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: axisTickColor, fontSize: 9, fontFamily: "JetBrains Mono" }}
            axisLine={{ stroke: axisLineColor }}
            tickLine={false}
            minTickGap={30}
          />
          <YAxis
            tick={{ fill: axisTickColor, fontSize: 9, fontFamily: "JetBrains Mono" }}
            axisLine={false}
            tickLine={false}
            width={34}
          />
          <Tooltip
            contentStyle={{
              background: tooltipBg,
              border: `1px solid ${tooltipBorder}`,
              borderRadius: 8,
              fontSize: 11,
              fontFamily: "JetBrains Mono",
              color: tooltipText,
              boxShadow: isLight
                ? "0 8px 24px -8px rgba(0,0,0,0.15)"
                : "0 8px 24px -8px rgba(0,0,0,0.6)",
            }}
            labelStyle={{ color: tooltipText }}
            itemStyle={{ color: strokeColor }}
            formatter={(v: number) => [`${v.toFixed(1)}${unit}`, "value"]}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={`url(#${gradientId}-stroke)`}
            strokeWidth={2.25}
            fill={`url(#${gradientId})`}
            isAnimationActive
            animationDuration={500}
            activeDot={{ r: 4, fill: strokeColor, stroke: tooltipBg, strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

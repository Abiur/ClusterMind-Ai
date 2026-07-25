import { useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, ResponsiveContainer, LabelList } from "recharts";

// Mirrors backend/app/agents/cost_agent.py exactly (RATE_PER_GB_BDT,
// MIN_HOURLY_COST_BDT) so projections here match what the Cost Agent would
// actually compute for a fleet of this size — not an independent guess.
const RATE_PER_GB_BDT = 15;
const MIN_HOURLY_COST_BDT = 300;
const MEMORY_OPTIONS = [24, 40, 48, 64, 80, 141];

function hourlyRate(gb: number) {
  return Math.max(gb * RATE_PER_GB_BDT, MIN_HOURLY_COST_BDT);
}

export default function ROICalculator() {
  const [gpuCount, setGpuCount] = useState(20);
  const [memoryGb, setMemoryGb] = useState(80);
  const [idleHoursPerDay, setIdleHoursPerDay] = useState(6);

  const perGpuRate = hourlyRate(memoryGb);
  const fleetHourly = perGpuRate * gpuCount;
  const fleetAnnualAlwaysOn = fleetHourly * 24 * 365;
  const annualSavings = perGpuRate * gpuCount * idleHoursPerDay * 365;
  const savingsPct = fleetAnnualAlwaysOn > 0 ? (annualSavings / fleetAnnualAlwaysOn) * 100 : 0;

  const fmt = (n: number) => `৳${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

  return (
    <div
      className="rounded-2xl p-5 flex flex-col gap-4"
      style={{
        background: "linear-gradient(160deg, rgba(61,220,132,0.06), rgba(39,208,255,0.05))",
        border: "1px solid rgba(61,220,132,0.2)",
        backdropFilter: "blur(10px)",
      }}
    >
      <h2 className="section-title flex items-center gap-2" style={{ color: "#3ddc84" }}>
        <span className="material-symbols-outlined text-[18px]">calculate</span>
        ROI Calculator — Project Your Fleet Savings
      </h2>
      <p className="font-label-xs text-[10px] text-on-surface-variant/70 -mt-2">
        Uses the same ৳{RATE_PER_GB_BDT}/GB/hr pricing model the Cost Agent runs live against your cluster.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
            Number of GPUs
          </label>
          <input
            type="number"
            min={1}
            max={2000}
            value={gpuCount}
            onChange={(e) => setGpuCount(Math.max(1, Number(e.target.value)))}
            className="bg-surface-container-lowest border border-outline-variant focus:border-primary rounded px-3 py-2.5 font-label-sm text-[13px] outline-none transition-colors"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
            Avg. VRAM per GPU
          </label>
          <select
            value={memoryGb}
            onChange={(e) => setMemoryGb(Number(e.target.value))}
            className="bg-surface-container-lowest border border-outline-variant focus:border-primary rounded px-3 py-2.5 font-label-sm text-[13px] outline-none transition-colors"
          >
            {MEMORY_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m}GB — {fmt(hourlyRate(m))}/hr
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
            Avg. idle hours/day: <span style={{ color: "#3ddc84" }}>{idleHoursPerDay}h</span>
          </label>
          <input
            type="range"
            min={0}
            max={20}
            value={idleHoursPerDay}
            onChange={(e) => setIdleHoursPerDay(Number(e.target.value))}
            className="w-full accent-[#3ddc84] mt-3"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-1">
        <div className="rounded-xl px-4 py-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--color-outline-variant)" }}>
          <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Fleet Cost / Hour</div>
          <div className="font-label-sm text-[18px] font-bold mt-1 text-on-surface">{fmt(fleetHourly)}</div>
        </div>
        <div className="rounded-xl px-4 py-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--color-outline-variant)" }}>
          <div className="font-label-xs text-[9px] uppercase text-on-surface-variant">Annual Cost (24/7)</div>
          <div className="font-label-sm text-[18px] font-bold mt-1 text-on-surface">{fmt(fleetAnnualAlwaysOn)}</div>
        </div>
        <div className="rounded-xl px-4 py-3" style={{ background: "rgba(61,220,132,0.1)", border: "1px solid rgba(61,220,132,0.35)" }}>
          <div className="font-label-xs text-[9px] uppercase" style={{ color: "#3ddc84" }}>
            Projected Annual Savings
          </div>
          <div className="font-label-sm text-[18px] font-bold mt-1" style={{ color: "#3ddc84" }}>
            {fmt(annualSavings)}{" "}
            <span className="font-label-xs text-[10px] font-normal opacity-80">({savingsPct.toFixed(0)}%)</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl p-4 mt-1" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid var(--color-outline-variant)" }}>
        <h3 className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant mb-3">
          Traditional Static Allocation vs. ClusterMind AI — Annual Fleet Cost
        </h3>
        <div style={{ height: 180 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={[
                { name: "Traditional\n(always-on)", cost: Math.round(fleetAnnualAlwaysOn) },
                { name: "ClusterMind AI\n(auto shutdown)", cost: Math.round(fleetAnnualAlwaysOn - annualSavings) },
              ]}
              margin={{ top: 24, right: 12, left: -10, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: "#9a9d9e", fontSize: 10, fontFamily: "JetBrains Mono" }}
                axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#9a9d9e", fontSize: 9, fontFamily: "JetBrains Mono" }}
                axisLine={false}
                tickLine={false}
                width={0}
                hide
              />
              <Tooltip
                formatter={(v: number) => [fmt(v), "Annual cost"]}
                contentStyle={{
                  background: "#1b1c1c",
                  border: "1px solid #444748",
                  borderRadius: 8,
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
              />
              <Bar dataKey="cost" radius={[6, 6, 0, 0]} maxBarSize={90}>
                <LabelList
                  dataKey="cost"
                  position="top"
                  formatter={(v: number) => fmt(v)}
                  style={{ fill: "#e3e2e2", fontSize: 11, fontFamily: "JetBrains Mono" }}
                />
                <Cell fill="#5a5c5e" />
                <Cell fill="#3ddc84" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="font-label-xs text-[9px] text-on-surface-variant/60 mt-1 text-center">
          Static allocation assumes every GPU stays powered on 24/7/365. ClusterMind AI's Cost Agent shuts down idle
          GPUs automatically, cutting {savingsPct.toFixed(0)}% off the annual bill for this fleet size.
        </p>
      </div>
    </div>
  );
}

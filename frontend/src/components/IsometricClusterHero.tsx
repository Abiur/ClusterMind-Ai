import type { GPU } from "../lib/api";

interface IsometricClusterHeroProps {
  gpus: GPU[];
  className?: string;
}

const STATUS_COLOR: Record<string, string> = {
  healthy: "#3ddc84",
  warning: "#e8b954",
  critical: "#ff6b6b",
};

/**
 * A real, data-driven isometric rack view — each unit represents an actual
 * GPU in the cluster (not decorative filler), colored by its live health
 * status, with a hover tooltip showing name/temp/usage. GPUs are grouped
 * into racks of 4 so the visual scales sensibly whether the cluster has
 * 4 GPUs or 40.
 */
export default function IsometricClusterHero({ gpus, className }: IsometricClusterHeroProps) {
  const UNITS_PER_RACK = 4;
  const racks: GPU[][] = [];
  for (let i = 0; i < gpus.length; i += UNITS_PER_RACK) {
    racks.push(gpus.slice(i, i + UNITS_PER_RACK));
  }
  // Cap visual rack count so a huge cluster doesn't overflow the hero card;
  // remaining GPUs are still represented, just folded into the last rack's count.
  const MAX_RACKS = 5;
  const visibleRacks = racks.slice(0, MAX_RACKS);
  const overflowCount = Math.max(0, gpus.length - visibleRacks.length * UNITS_PER_RACK);

  const rackWidth = 108;
  const rackGap = 22;
  const totalWidth = visibleRacks.length * rackWidth + (visibleRacks.length - 1) * rackGap + 40;

  return (
    <svg
      viewBox={`0 0 ${Math.max(totalWidth, 320)} 240`}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Isometric view of the GPU cluster, colored by live health status"
    >
      <defs>
        <linearGradient id="rackTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#26282a" />
          <stop offset="100%" stopColor="#1a1b1c" />
        </linearGradient>
        <linearGradient id="rackFront" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#17181a" />
          <stop offset="100%" stopColor="#0c0d0e" />
        </linearGradient>
      </defs>

      {/* soft floor glow */}
      <ellipse cx={totalWidth / 2} cy="225" rx={totalWidth / 2.2} ry="10" fill="#7c5cff" opacity="0.06" />

      {visibleRacks.map((rack, rackIdx) => {
        const rx = 20 + rackIdx * (rackWidth + rackGap);
        const isLastVisible = rackIdx === visibleRacks.length - 1;
        return (
          <g key={rackIdx} transform={`translate(${rx}, 10)`}>
            {/* cabinet body — isometric box */}
            <polygon points="0,20 44,0 88,20 44,40" fill="url(#rackTop)" stroke="#343535" strokeWidth="1" />
            <polygon points="0,20 0,200 44,220 44,40" fill="url(#rackFront)" stroke="#2a2b2c" strokeWidth="1" />
            <polygon points="44,40 44,220 88,200 88,20" fill="#0a0b0c" stroke="#2a2b2c" strokeWidth="1" />

            {/* one slot per GPU in this rack, colored by real status */}
            {rack.map((gpu, i) => {
              const y = 48 + i * 38;
              const color = STATUS_COLOR[gpu.status] ?? "#8e9192";
              const isCritical = gpu.status === "critical";
              return (
                <g key={gpu.id}>
                  <title>
                    {gpu.name} · {gpu.status} · {gpu.temperature.toFixed(0)}°C · {gpu.usage.toFixed(0)}% util
                  </title>
                  <polygon
                    points={`4,${y} 84,${y - 16} 84,${y - 4} 4,${y + 12}`}
                    fill="#17181a"
                    stroke="#2f3031"
                    strokeWidth="0.6"
                  />
                  <circle cx={16} cy={y + 2} r={2.6} fill={color}>
                    {isCritical ? (
                      <animate attributeName="opacity" values="1;0.25;1" dur="0.9s" repeatCount="indefinite" />
                    ) : (
                      <animate attributeName="opacity" values="1;0.55;1" dur={`${2 + i * 0.3}s`} repeatCount="indefinite" />
                    )}
                  </circle>
                  <rect x={30} y={y - 12} width={44} height={1.6} fill="#33343580" />
                  <rect x={30} y={y - 7} width={30} height={1.6} fill="#33343580" />
                </g>
              );
            })}

            {/* GPU count label under the rack */}
            <text
              x={44}
              y={236}
              textAnchor="middle"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
              fill="#8e9192"
              letterSpacing="0.05em"
            >
              {isLastVisible && overflowCount > 0 ? `+${overflowCount} more` : `RACK ${String(rackIdx + 1).padStart(2, "0")}`}
            </text>
          </g>
        );
      })}

      {/* ambient floating particles for polish, same signature as the rest of the product */}
      <g opacity="0.45">
        <circle cx={totalWidth * 0.15} cy="30" r="1.6" fill="#27d0ff">
          <animate attributeName="cy" values="30;10;30" dur="4.5s" repeatCount="indefinite" />
        </circle>
        <circle cx={totalWidth * 0.85} cy="55" r="1.6" fill="#e8b954">
          <animate attributeName="cy" values="55;30;55" dur="5s" repeatCount="indefinite" />
        </circle>
      </g>
    </svg>
  );
}

import type { CandidateDebug, WhyNotEntry } from "../lib/api";

interface DecisionTreeDiagramProps {
  jobName: string;
  winnerName: string | null;
  candidates: CandidateDebug[];
  whyNotOthers: WhyNotEntry[];
}

/**
 * Renders the scheduler's decision as a small decision tree: the job at the
 * root, branching to every eligible GPU candidate, with the winner
 * highlighted in green and every rejected candidate labelled with the
 * dominant reason it lost — a visual version of `why_not_others`.
 */
export default function DecisionTreeDiagram({ jobName, winnerName, candidates, whyNotOthers }: DecisionTreeDiagramProps) {
  if (candidates.length === 0) return null;

  const reasonFor = (gpuId: number) =>
    whyNotOthers.find((w) => w.gpu_id === gpuId)?.explanation.split(" due to ")[1]?.split(" (final")[0];

  // `candidates` arrives already ranked winner-first, which meant the
  // diagram always spotlighted node #1 regardless of which physical GPU
  // actually won — a repeated demo could look "stuck" on the same branch.
  // Re-order by GPU identity instead, so the winner's position genuinely
  // reflects which real GPU it is, and only fall back to truncating once
  // we're sure the winner survives the cut.
  const byIdentity = [...candidates].sort((a, b) => a.gpu_id - b.gpu_id);
  const MAX_NODES = 8; // the demo fleet tops out at 8 GPUs, so this shows everything by default
  let nodes = byIdentity.slice(0, MAX_NODES);
  if (byIdentity.length > MAX_NODES && !nodes.some((c) => c.name === winnerName)) {
    const winner = byIdentity.find((c) => c.name === winnerName);
    if (winner) nodes = [...nodes.slice(0, MAX_NODES - 1), winner];
  }
  const nodeWidth = 168;
  const gapX = 20;
  const totalWidth = Math.max(560, nodes.length * (nodeWidth + gapX));
  const rootX = totalWidth / 2;
  const rootY = 34;
  const nodeY = 150;
  const startX = (totalWidth - (nodes.length * nodeWidth + (nodes.length - 1) * gapX)) / 2 + nodeWidth / 2;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${totalWidth} 260`}
        width="100%"
        style={{ minWidth: totalWidth * 0.55 }}
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Root node: the job request */}
        <g>
          <rect x={rootX - 90} y={rootY - 20} width={180} height={40} rx={6} fill="#141516" stroke="#3a3b3c" />
          <text x={rootX} y={rootY + 5} textAnchor="middle" fontSize="11" fill="#e9e9e9" fontFamily="monospace">
            {jobName.length > 22 ? jobName.slice(0, 20) + "…" : jobName}
          </text>
        </g>

        {nodes.map((c, i) => {
          const cx = startX + i * (nodeWidth + gapX);
          const isWinner = c.name === winnerName;
          const stroke = isWinner ? "#3ddc84" : "#ff6b6b";
          const reason = isWinner ? null : reasonFor(c.gpu_id);
          return (
            <g key={c.gpu_id}>
              {/* Branch line from root to this candidate */}
              <path
                d={`M ${rootX} ${rootY + 20} L ${rootX} ${rootY + 45} L ${cx} ${nodeY - 50} L ${cx} ${nodeY - 34}`}
                fill="none"
                stroke={isWinner ? "#3ddc84" : "#3a3b3c"}
                strokeWidth={isWinner ? 1.75 : 1}
              />

              {/* Candidate node */}
              <rect
                x={cx - nodeWidth / 2}
                y={nodeY - 32}
                width={nodeWidth}
                height={64}
                rx={6}
                fill={isWinner ? "rgba(61,220,132,0.08)" : "#141516"}
                stroke={stroke}
                strokeWidth={isWinner ? 1.75 : 1}
              />
              <text
                x={cx}
                y={nodeY - 12}
                textAnchor="middle"
                fontSize="10"
                fontFamily="monospace"
                fill={isWinner ? "#3ddc84" : "#c9c9c9"}
              >
                {c.name.length > 20 ? c.name.slice(0, 18) + "…" : c.name}
              </text>
              <text x={cx} y={nodeY + 4} textAnchor="middle" fontSize="9" fill="#8b8b8b" fontFamily="monospace">
                score {c.final_score.toFixed(1)} · ML {c.ml_success_pct.toFixed(0)}%
              </text>
              <text
                x={cx}
                y={nodeY + 18}
                textAnchor="middle"
                fontSize="9"
                fontWeight={700}
                fill={isWinner ? "#3ddc84" : "#ff6b6b"}
                fontFamily="monospace"
              >
                {isWinner ? "✓ SELECTED" : "✕ REJECTED"}
              </text>

              {/* Reason leaf below rejected nodes */}
              {!isWinner && reason && (
                <text x={cx} y={nodeY + 46} textAnchor="middle" fontSize="8.5" fill="#8b8b8b" fontFamily="monospace">
                  {reason.length > 22 ? reason.slice(0, 20) + "…" : reason}
                </text>
              )}
            </g>
          );
        })}

        {candidates.length > nodes.length && (
          <text x={rootX} y={252} textAnchor="middle" fontSize="9" fill="#8b8b8b" fontFamily="monospace">
            +{candidates.length - nodes.length} more candidate(s) evaluated (see list below)
          </text>
        )}
      </svg>
    </div>
  );
}

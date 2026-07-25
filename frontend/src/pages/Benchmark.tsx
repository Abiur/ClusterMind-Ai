type Support = "full" | "partial" | "none";

interface FeatureRow {
  feature: string;
  detail: string;
  clustermind: Support;
  runai: Support;
  k8s: Support;
  slurm: Support;
}

const ROWS: FeatureRow[] = [
  {
    feature: "Predictive failure detection",
    detail: "Flags a GPU before it fails, not after",
    clustermind: "full",
    runai: "partial",
    k8s: "none",
    slurm: "none",
  },
  {
    feature: "Hybrid rule + ML scheduling",
    detail: "Trained model blended with interpretable rules",
    clustermind: "full",
    runai: "partial",
    k8s: "none",
    slurm: "partial",
  },
  {
    feature: "Plain-English decision explanations",
    detail: "\"Why did my job go here / get queued\"",
    clustermind: "full",
    runai: "none",
    k8s: "none",
    slurm: "none",
  },
  {
    feature: "Fair-share quota + over-quota borrowing",
    detail: "Deserved share, borrow idle capacity",
    clustermind: "full",
    runai: "full",
    k8s: "none",
    slurm: "partial",
  },
  {
    feature: "Fairness memory / karma ledger",
    detail: "Stops repeat over-borrowing from one team",
    clustermind: "full",
    runai: "none",
    k8s: "none",
    slurm: "none",
  },
  {
    feature: "Automatic cost-saving shutdown recommendations",
    detail: "Idle-GPU detection with ৳/hr estimates",
    clustermind: "full",
    runai: "partial",
    k8s: "none",
    slurm: "none",
  },
  {
    feature: "MIG (Multi-Instance GPU) partitioning",
    detail: "Slice one card for several small jobs",
    clustermind: "full",
    runai: "full",
    k8s: "partial",
    slurm: "partial",
  },
  {
    feature: "Priority preemption",
    detail: "Critical jobs can evict lower-priority ones",
    clustermind: "full",
    runai: "full",
    k8s: "partial",
    slurm: "full",
  },
  {
    feature: "Live auto-migration on predicted failure",
    detail: "Moves a job off a GPU before it crashes",
    clustermind: "full",
    runai: "none",
    k8s: "none",
    slurm: "none",
  },
  {
    feature: "Natural-language assistant",
    detail: "Ask the cluster questions, submit jobs by chat",
    clustermind: "full",
    runai: "none",
    k8s: "none",
    slurm: "none",
  },
  {
    feature: "Deployment scale",
    detail: "Where each tool actually operates",
    clustermind: "partial",
    runai: "full",
    k8s: "full",
    slurm: "full",
  },
];

const SUPPORT_META: Record<Support, { icon: string; color: string; label: string }> = {
  full: { icon: "check_circle", color: "#3ddc84", label: "Yes" },
  partial: { icon: "adjust", color: "#e8b954", label: "Partial" },
  none: { icon: "cancel", color: "#5a5c5e", label: "No" },
};

function SupportCell({ value }: { value: Support }) {
  const meta = SUPPORT_META[value];
  return (
    <td className="px-4 py-3 text-center">
      <span className="inline-flex items-center gap-1 justify-center">
        <span className="material-symbols-outlined text-[16px]" style={{ color: meta.color }}>
          {meta.icon}
        </span>
      </span>
    </td>
  );
}

export default function BenchmarkPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="page-title">Benchmark — Where ClusterMind AI Stands</h1>
        <p className="page-subtitle">
          Feature-by-feature comparison against NVIDIA Run:ai, the Kubernetes default scheduler, and SLURM — based on
          each project's own published docs. ClusterMind AI is a small/simulated-scale project; the comparison is
          about the *ideas* each system implements, not claiming equivalent production maturity.
        </p>
      </div>

      <div className="card-surface rounded overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-outline-variant">
              <th className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3">
                Feature
              </th>
              <th className="font-label-xs text-[9px] uppercase tracking-wider px-4 py-3 text-center" style={{ color: "#a794ff" }}>
                ClusterMind AI
              </th>
              <th className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3 text-center">
                NVIDIA Run:ai
              </th>
              <th className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3 text-center">
                K8s Default Scheduler
              </th>
              <th className="font-label-xs text-[9px] uppercase tracking-wider text-on-surface-variant px-4 py-3 text-center">
                SLURM
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.feature} className="border-b border-outline-variant/50 hover:bg-surface-container transition-colors">
                <td className="px-4 py-3">
                  <div className="font-label-sm text-[12px] text-on-surface">{row.feature}</div>
                  <div className="font-label-xs text-[9px] text-on-surface-variant/60 mt-0.5">{row.detail}</div>
                </td>
                <SupportCell value={row.clustermind} />
                <SupportCell value={row.runai} />
                <SupportCell value={row.k8s} />
                <SupportCell value={row.slurm} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-4 font-label-xs text-[10px] text-on-surface-variant/70">
        {(Object.keys(SUPPORT_META) as Support[]).map((k) => (
          <div key={k} className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[14px]" style={{ color: SUPPORT_META[k].color }}>
              {SUPPORT_META[k].icon}
            </span>
            {SUPPORT_META[k].label}
          </div>
        ))}
      </div>

      <div className="card-surface rounded p-5">
        <h2 className="section-title mb-3">Related Work &amp; Positioning</h2>
        <p className="font-label-xs text-[11px] text-on-surface-variant/80 leading-relaxed">
          Run:ai (and its open-sourced KAI Scheduler) pioneered project quotas, over-quota borrowing, and
          priority-weighted preemption for GPU clusters on Kubernetes — at real data-center scale. The Kubernetes
          default scheduler and SLURM are general-purpose batch/pod schedulers not purpose-built for GPU health or
          cost economics. ClusterMind AI's contribution isn't out-orchestrating any of these at scale — it's making
          three ideas concrete and demoable at small scale: (1) a hybrid rule+ML health model that predicts failure
          <i> before</i> it happens instead of just reporting it, (2) a fairness ledger that remembers borrowing
          history instead of treating every over-quota request as a fresh coin flip, and (3) narrating every decision
          in plain English instead of leaving operators to read quota graphs.
        </p>
      </div>
    </div>
  );
}

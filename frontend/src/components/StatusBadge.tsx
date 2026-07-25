interface StatusBadgeProps {
  status: string;
}

const STYLES: Record<string, string> = {
  healthy: "text-[#3ddc84] border-[#3ddc84]/40 bg-[#3ddc84]/10",
  warning: "text-[#e8b954] border-[#e8b954]/40 bg-[#e8b954]/10",
  critical: "text-[#ff6b6b] border-[#ff6b6b]/40 bg-[#ff6b6b]/10",
  running: "text-[#3ddc84] border-[#3ddc84]/40 bg-[#3ddc84]/10",
  queued: "text-[#ffb648] border-[#ffb648]/40 bg-[#ffb648]/10",
  completed: "text-[#3ddc84] border-[#3ddc84]/40 bg-[#3ddc84]/10",
  failed: "text-[#ff6b6b] border-[#ff6b6b]/40 bg-[#ff6b6b]/10",
  cancelled: "text-on-surface-variant border-outline-variant bg-surface-container line-through",
  preempted: "text-preempted border-preempted/40 bg-preempted/10",
};

export default function StatusBadge({ status }: StatusBadgeProps) {
  const style = STYLES[status] || STYLES.queued;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-label-xs text-[9px] uppercase tracking-wider ${style}`}
    >
      <span className={`status-dot ${status === "healthy" || status === "running" || status === "completed" ? "healthy" : status}`} />
      {status}
    </span>
  );
}

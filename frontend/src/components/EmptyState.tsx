interface EmptyStateProps {
  icon?: string;
  title: string;
  hint?: string;
  compact?: boolean;
}

/** Small SVG illustration + subtle text for empty lists/pages, used instead of
 * a bare "No data" string. */
export default function EmptyState({ title, hint, compact = false }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "py-6" : "py-14"} gap-3`}>
      <svg
        width={compact ? 56 : 84}
        height={compact ? 56 : 84}
        viewBox="0 0 96 96"
        fill="none"
        className="opacity-70"
      >
        <circle cx="48" cy="48" r="46" stroke="var(--color-outline-variant)" strokeWidth="1.5" strokeDasharray="4 5" />
        <rect x="26" y="34" width="44" height="30" rx="4" fill="var(--color-surface-container-high)" stroke="var(--color-outline)" strokeWidth="1.2" />
        <path d="M26 46h44" stroke="var(--color-outline)" strokeWidth="1.2" />
        <circle cx="34" cy="40" r="1.6" fill="var(--color-on-surface-variant)" />
        <circle cx="40" cy="40" r="1.6" fill="var(--color-on-surface-variant)" />
        <path d="M36 54l6 6 12-12" stroke="var(--color-status-healthy)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      </svg>
      <div>
        <p className="font-label-sm text-[12px] text-on-surface-variant/80">{title}</p>
        {hint && <p className="font-label-xs text-[9px] text-on-surface-variant/45 mt-1 uppercase tracking-wider">{hint}</p>}
      </div>
    </div>
  );
}

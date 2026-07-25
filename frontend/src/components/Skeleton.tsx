interface SkeletonProps {
  className?: string;
  style?: React.CSSProperties;
}

/** A single gray pulsing shimmer block. Compose these to build skeleton layouts. */
export function Skeleton({ className = "", style }: SkeletonProps) {
  return <div className={`skeleton ${className}`} style={style} />;
}

/** Skeleton for a StatCard-shaped tile. */
export function StatCardSkeleton() {
  return (
    <div className="card-surface rounded p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-2.5 w-16" />
        <Skeleton className="h-4 w-4 rounded-full" />
      </div>
      <Skeleton className="h-7 w-20" />
      <Skeleton className="h-2 w-24" />
    </div>
  );
}

/** Skeleton for a GPU-card-shaped tile (grid view). */
export function GpuCardSkeleton() {
  return (
    <div className="card-surface rounded p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2 w-20" />
        </div>
        <Skeleton className="h-5 w-16 rounded" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-14 w-full rounded-full" />
        <Skeleton className="h-14 w-full rounded-full" />
        <Skeleton className="h-14 w-full rounded-full" />
      </div>
      <Skeleton className="h-8 w-full" />
      <div className="flex gap-2">
        <Skeleton className="h-8 flex-1" />
        <Skeleton className="h-8 w-10" />
      </div>
    </div>
  );
}

/** Skeleton for a simple chart card. */
export function ChartSkeleton({ height = 220 }: { height?: number }) {
  return <Skeleton className="w-full" style={{ height }} />;
}

/** Skeleton row for a table. */
export function RowSkeleton({ cols = 5 }: { cols?: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="py-2 pr-3">
          <Skeleton className="h-3 w-full" />
        </td>
      ))}
    </tr>
  );
}

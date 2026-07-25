interface JobFlowLineProps {
  gpuName: string;
  playKey: string | number;
}

/** Animated SVG path showing a job "traveling" from the queue to its assigned GPU. */
export default function JobFlowLine({ gpuName, playKey }: JobFlowLineProps) {
  const pathD = "M 20,30 C 90,30 90,30 160,30";
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="flex flex-col items-center">
        <span className="material-symbols-outlined text-[16px] text-on-surface-variant">work</span>
        <span className="font-label-xs text-[7px] uppercase text-on-surface-variant/60">Job</span>
      </div>
      <svg viewBox="0 0 180 60" className="flex-1 h-[36px]" key={playKey}>
        <path d={pathD} fill="none" stroke="#343535" strokeWidth="2" />
        <path d={pathD} fill="none" stroke="#3ddc84" strokeWidth="2" className="flow-path" />
        <circle r="3.5" fill="#3ddc84" className="flow-dot" style={{ offsetPath: `path('${pathD}')` } as React.CSSProperties} />
      </svg>
      <div className="flex flex-col items-center min-w-0">
        <span className="material-symbols-outlined text-[16px] text-status-healthy">memory</span>
        <span className="font-label-xs text-[7px] uppercase text-on-surface-variant/60 truncate max-w-[70px]">
          {gpuName}
        </span>
      </div>
    </div>
  );
}

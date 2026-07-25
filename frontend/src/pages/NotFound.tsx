import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background text-on-background gap-4">
      <span className="font-display-lg text-[64px] text-primary">404</span>
      <p className="font-label-sm text-[12px] uppercase tracking-wider text-on-surface-variant">
        Sector not found in the cluster map
      </p>
      <Link
        to="/dashboard"
        className="mt-4 bg-primary text-on-primary font-label-sm font-bold px-5 py-2.5 rounded uppercase tracking-wider text-[11px] hover:opacity-90 transition-all"
      >
        Return to Dashboard
      </Link>
    </div>
  );
}

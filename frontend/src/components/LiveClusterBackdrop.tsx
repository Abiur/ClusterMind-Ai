import { useEffect, useState } from "react";
import { endpoints, type GPU } from "../lib/api";

/**
 * The login screen's signature element: an ambient grid of dots, one per
 * real GPU in the cluster, colored by live health status and gently
 * pulsing — the same telemetry the dashboard shows, visible before you
 * even sign in. Grounded in what this product actually does (monitor a
 * GPU fleet) rather than decorative abstract shapes.
 *
 * Fails quiet: while loading or if the request fails, renders a neutral
 * placeholder grid so the page never looks broken.
 */
export default function LiveClusterBackdrop({ tint = "default" }: { tint?: "default" | "amber" }) {
  const [gpus, setGpus] = useState<GPU[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    endpoints
      .gpus()
      .then(({ data }) => !cancelled && setGpus(data))
      .catch(() => !cancelled && setGpus([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const cells = gpus && gpus.length > 0 ? gpus : Array.from({ length: 8 });
  const colorFor = (status?: string) => {
    if (tint === "amber") return "rgba(232, 185, 84, 0.55)";
    if (status === "critical") return "var(--color-status-critical)";
    if (status === "warning") return "var(--color-status-warning)";
    if (status === "healthy") return "var(--color-status-healthy)";
    return "var(--color-outline-variant)";
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden opacity-[0.16]"
      style={{
        maskImage: "radial-gradient(ellipse 80% 60% at 50% 30%, #000 30%, transparent 90%)",
        WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 30%, #000 30%, transparent 90%)",
      }}
    >
      <div className="grid grid-cols-12 gap-6 p-10 w-full h-full">
        {Array.from({ length: 96 }).map((_, i) => {
          const gpu = cells[i % cells.length] as GPU | undefined;
          const status = (gpu as GPU | undefined)?.status;
          const isLive = !!gpus && gpus.length > 0;
          const shouldPulse = isLive && (status === "warning" || status === "critical");
          return (
            <span
              key={i}
              className={`rounded-full ${shouldPulse ? "backdrop-node-pulse" : ""}`}
              style={{
                width: 5,
                height: 5,
                background: colorFor(status),
                boxShadow: shouldPulse ? `0 0 10px 2px ${colorFor(status)}` : "none",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

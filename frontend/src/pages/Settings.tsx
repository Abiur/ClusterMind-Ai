import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, API_BASE_URL, type Weights } from "../lib/api";
import { useAuth } from "../lib/useAuth";
import { useNotificationsEnabled, setNotificationsEnabled } from "../lib/useNotificationSettings";
import WeightSliders from "../components/WeightSliders";

export default function SettingsPage() {
  const { operatorId } = useAuth();
  const [pollInterval, setPollInterval] = useState(2);
  const notifications = useNotificationsEnabled();
  const [localWeights, setLocalWeights] = useState<Weights | null>(null);
  const queryClient = useQueryClient();

  const { data: weightsData } = useQuery({
    queryKey: ["scheduler-weights"],
    queryFn: () => endpoints.getWeights(),
  });

  useEffect(() => {
    if (weightsData?.data && !localWeights) setLocalWeights(weightsData.data);
  }, [weightsData, localWeights]);

  const weightsMutation = useMutation({
    mutationFn: (w: Weights) => endpoints.setWeights(w),
    onSuccess: () => {
      toast.success("Scheduler weights updated — applies to the next job submission.");
      queryClient.invalidateQueries({ queryKey: ["scheduler-weights"] });
    },
    onError: () => toast.error("Failed to update weights."),
  });

  const handleWeightChange = (key: keyof Weights, value: number) => {
    setLocalWeights((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const save = () => {
    toast.success("Settings saved for this session.");
    if (localWeights) weightsMutation.mutate(localWeights);
  };

  const download = (url: string, label: string) => {
    window.open(url, "_blank");
    toast.success(`${label} export started.`);
  };

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">
          Cluster connection, scheduler weighting, and operator preferences.
        </p>
      </div>

      <div className="card-surface rounded p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between border-b border-outline-variant pb-4">
          <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
            Operator
          </span>
          <span className="font-label-sm text-[12px] text-on-surface">{operatorId}</span>
        </div>

        <div className="flex items-center justify-between border-b border-outline-variant pb-4">
          <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
            Backend API URL
          </span>
          <span className="font-label-sm text-[12px] text-on-surface">{API_BASE_URL}</span>
        </div>

        <div className="flex items-center justify-between border-b border-outline-variant pb-4">
          <div className="flex flex-col">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
              Dashboard Poll Interval
            </span>
            <span className="font-label-xs text-[9px] text-on-surface-variant/50">Seconds between live refreshes</span>
          </div>
          <input
            type="number"
            min={1}
            max={10}
            value={pollInterval}
            onChange={(e) => setPollInterval(Number(e.target.value))}
            className="w-20 bg-surface-container-lowest border border-outline focus:border-primary rounded px-2 py-1.5 font-label-sm text-[12px] text-right outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="relative flex items-center justify-center shrink-0" style={{ width: 34, height: 34 }}>
              <span
                className={`absolute inset-0 rounded-full ${notifications ? "glow-pulse" : ""}`}
                style={{
                  background: notifications ? "rgba(39,208,255,0.15)" : "rgba(255,255,255,0.04)",
                  border: `1px solid ${notifications ? "rgba(39,208,255,0.4)" : "var(--color-outline-variant)"}`,
                }}
              />
              <span
                className="material-symbols-outlined text-[17px] relative"
                style={{ color: notifications ? "#27d0ff" : "var(--color-on-surface-variant)" }}
              >
                {notifications ? "notifications_active" : "notifications_off"}
              </span>
              {notifications && (
                <span
                  className="absolute rounded-full"
                  style={{
                    width: 8,
                    height: 8,
                    top: -1,
                    right: -1,
                    background: "#3ddc84",
                    border: "2px solid var(--color-surface-container-low)",
                  }}
                />
              )}
            </span>
            <div className="flex flex-col">
              <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
                Alert Channel
              </span>
              <span className="font-label-xs text-[9px] text-on-surface-variant/50">
                {notifications ? "Live — toasts fire on GPU/job status changes" : "Silent — events still land in the bell log"}
              </span>
            </div>
          </div>

          {/* Segmented "hardware rocker" style switch instead of a generic
              iOS pill — reads more like a monitoring-console control than a
              phone settings toggle, and the sliding highlight + live dot
              make the current state unambiguous at a glance. */}
          <div
            role="radiogroup"
            aria-label="Alert channel"
            className="relative grid grid-cols-2 rounded-full p-1 shrink-0"
            style={{ background: "var(--color-surface-container-high)", border: "1px solid var(--color-outline-variant)", width: 148 }}
          >
            <span
              className="absolute top-1 bottom-1 rounded-full transition-transform duration-300 ease-out"
              style={{
                width: "calc(50% - 4px)",
                left: 4,
                background: notifications
                  ? "linear-gradient(135deg, #27d0ff, #7c6bff)"
                  : "var(--color-surface-container-highest, #3a3d3e)",
                transform: notifications ? "translateX(100%)" : "translateX(0%)",
                boxShadow: notifications ? "0 2px 10px rgba(39,208,255,0.35)" : "none",
              }}
            />
            <button
              type="button"
              role="radio"
              aria-checked={!notifications}
              onClick={() => {
                if (!notifications) return;
                setNotificationsEnabled(false);
                toast.success("Notifications muted.");
              }}
              className="relative z-10 py-1.5 font-label-xs text-[9px] uppercase tracking-wider transition-colors"
              style={{ color: !notifications ? "#0b0c0e" : "var(--color-on-surface-variant)" }}
            >
              Silent
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={notifications}
              onClick={() => {
                if (notifications) return;
                setNotificationsEnabled(true);
                toast.success("Notifications enabled.");
              }}
              className="relative z-10 py-1.5 font-label-xs text-[9px] uppercase tracking-wider transition-colors flex items-center justify-center gap-1"
              style={{ color: notifications ? "#0b0c0e" : "var(--color-on-surface-variant)" }}
            >
              Live
              {notifications && (
                <span className="flex items-end gap-[1.5px] h-[8px]">
                  {[3, 6, 4].map((h, i) => (
                    <span
                      key={i}
                      className="w-[2px] rounded-full"
                      style={{
                        height: h,
                        background: "#0b0c0e",
                        animation: `ai-bar-scan 0.9s ease-in-out ${i * 0.12}s infinite`,
                      }}
                    />
                  ))}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="card-surface rounded p-6 flex flex-col gap-1">
        <h2 className="font-label-sm text-[12px] uppercase tracking-wider text-primary mb-1">
          Scheduler Weighted Scoring
        </h2>
        <p className="font-label-xs text-[9px] text-on-surface-variant/60 mb-4">
          Tune how much each factor influences GPU selection. Applies cluster-wide, live.
        </p>
        {localWeights ? (
          <WeightSliders weights={localWeights} onChange={handleWeightChange} />
        ) : (
          <p className="font-label-xs text-[10px] text-on-surface-variant/50">Loading weights...</p>
        )}
      </div>

      <div className="card-surface rounded p-6 flex flex-col gap-3">
        <h2 className="font-label-sm text-[12px] uppercase tracking-wider text-primary mb-1">Export Reports</h2>
        <p className="font-label-xs text-[9px] text-on-surface-variant/60 mb-2">
          Download decision logs and cost savings as a report.
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => download(endpoints.exportCsvUrl(), "CSV")}
            className="flex-1 flex items-center justify-center gap-2 border border-outline-variant hover:border-outline rounded py-2.5 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">description</span>
            Export CSV
          </button>
          <button
            onClick={() => download(endpoints.exportPdfUrl(), "PDF")}
            className="flex-1 flex items-center justify-center gap-2 border border-outline-variant hover:border-outline rounded py-2.5 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
            Export PDF
          </button>
        </div>
      </div>

      <button
        onClick={save}
        className="mt-1 bg-primary text-on-primary font-label-sm font-bold py-3 rounded uppercase tracking-[0.15em] hover:opacity-90 transition-all btn-interactive"
      >
        Save Settings
      </button>
    </div>
  );
}

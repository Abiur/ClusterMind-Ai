import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, type GPU } from "../../lib/api";
import { playSuccessSound, playErrorSound, playClickSound } from "../../lib/useSoundEffects";

const MODELS = ["NVIDIA H100 SXM5", "NVIDIA A100 80GB", "NVIDIA RTX 6000 Ada", "NVIDIA L40S"];
const MEMORY_OPTIONS = [24, 40, 48, 64, 80, 141];

/**
 * Admin Console — Create GPU. Unlike the operator-facing "Request GPU" flow
 * (which queues a request for an admin to approve), this hits POST /gpus
 * directly and provisions the node immediately. Includes a custom Name
 * field so admins aren't stuck with an auto-generated name.
 */
export default function AdminCreateGpu() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [model, setModel] = useState(MODELS[0]);
  const [cluster, setCluster] = useState("Dhaka-DC");
  const [memory, setMemory] = useState(80);

  const { data: gpusData, isLoading } = useQuery({
    queryKey: ["admin-gpus-create-page"],
    queryFn: () => endpoints.gpus(),
    refetchInterval: 4000,
  });
  const gpus: GPU[] = gpusData?.data ?? [];

  const createMutation = useMutation({
    mutationFn: () =>
      endpoints.addGpu({
        name: name.trim() ? name.trim() : undefined,
        model_name: model,
        cluster: cluster.trim() || "Dhaka-DC",
        memory_total: memory,
      }),
    onSuccess: (res) => {
      playSuccessSound();
      toast.success(`GPU "${res.data.name}" created`, { description: `${model} · ${cluster} · ${memory}GB VRAM` });
      setName("");
      queryClient.invalidateQueries({ queryKey: ["admin-gpus-create-page"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
      queryClient.invalidateQueries({ queryKey: ["admin-gpus"] });
      queryClient.invalidateQueries({ queryKey: ["clusters"] });
    },
    onError: (err: any) => {
      playErrorSound();
      toast.error("Failed to create GPU", { description: err?.response?.data?.detail || "Please try again." });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) => endpoints.removeGpu(id),
    onSuccess: () => {
      playClickSound();
      toast.success("GPU removed");
      queryClient.invalidateQueries({ queryKey: ["admin-gpus-create-page"] });
      queryClient.invalidateQueries({ queryKey: ["gpus"] });
    },
    onError: () => {
      playErrorSound();
      toast.error("Could not remove GPU");
    },
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="page-title">Create GPU</h1>
        <p className="page-subtitle">Provision a new GPU node into the fleet directly — no approval queue.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-6">
        {/* --- Create form --- */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="card-surface rounded p-5 flex flex-col gap-4 h-fit"
        >
          <h2 className="section-title">New GPU node</h2>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
              GPU Name <span className="text-on-surface-variant/50 normal-case">(optional — auto-generated if blank)</span>
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. GPU-Titan-01"
              maxLength={64}
              className="bg-surface-container border border-outline-variant rounded px-3 py-2.5 text-[13px] text-on-surface outline-none focus:border-primary transition-colors"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Model</span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="bg-surface-container border border-outline-variant rounded px-3 py-2.5 text-[13px] text-on-surface outline-none focus:border-primary transition-colors"
            >
              {MODELS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Cluster</span>
            <input
              value={cluster}
              onChange={(e) => setCluster(e.target.value)}
              placeholder="Dhaka-DC"
              className="bg-surface-container border border-outline-variant rounded px-3 py-2.5 text-[13px] text-on-surface outline-none focus:border-primary transition-colors"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">VRAM (GB)</span>
            <div className="flex flex-wrap gap-1.5">
              {MEMORY_OPTIONS.map((gb) => (
                <button
                  type="button"
                  key={gb}
                  onClick={() => setMemory(gb)}
                  className={`px-3 py-1.5 rounded font-label-xs text-[11px] border transition-all ${
                    memory === gb
                      ? "border-primary text-primary bg-primary/10"
                      : "border-outline-variant text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {gb}GB
                </button>
              ))}
            </div>
          </label>

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="mt-1 accent-btn font-label-sm font-bold px-4 py-3 rounded uppercase tracking-[0.15em] text-[12px] flex items-center justify-center gap-2 disabled:opacity-60 btn-interactive"
          >
            <span className="material-symbols-outlined text-[17px]">
              {createMutation.isPending ? "hourglass_top" : "add_box"}
            </span>
            {createMutation.isPending ? "Creating…" : "Create GPU"}
          </button>
        </form>

        {/* --- Existing fleet, quick reference / delete --- */}
        <div className="card-surface rounded p-5">
          <h2 className="section-title mb-3">Existing GPUs ({gpus.length})</h2>
          {isLoading ? (
            <p className="font-label-xs text-[10px] text-on-surface-variant/50">Loading fleet…</p>
          ) : gpus.length === 0 ? (
            <p className="font-label-xs text-[10px] text-on-surface-variant/50">No GPUs provisioned yet.</p>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-[520px] overflow-y-auto pr-1">
              {gpus.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 rounded px-3 py-2.5 border border-outline-variant bg-surface-container"
                >
                  <div className="min-w-0">
                    <p className="font-label-sm text-[12px] text-on-surface truncate">{g.name}</p>
                    <p className="font-label-xs text-[9px] text-on-surface-variant/60 uppercase">
                      {g.cluster} · {g.memory_total}GB · {g.status}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      if (window.confirm(`Remove ${g.name} from the fleet? This cannot be undone.`)) {
                        removeMutation.mutate(g.id);
                      }
                    }}
                    title="Remove GPU"
                    className="shrink-0 text-on-surface-variant/50 hover:text-status-critical transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

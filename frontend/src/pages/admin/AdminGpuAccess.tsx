import { useMemo, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { endpoints } from "../../lib/api";
import { useOperators, assignGpus } from "../../lib/operatorStore";

export default function AdminGpuAccess() {
  const { data: gpus, isLoading } = useQuery({
    queryKey: ["admin-gpu-access"],
    queryFn: () => endpoints.gpus().then((r) => r.data),
  });

  const location = useLocation();
  const navigate = useNavigate();
  const operators = useOperators();
  const operatorId = (location.state as { operatorId?: string } | null)?.operatorId ?? null;
  const operator = operatorId ? operators.find((o) => o.id === operatorId) ?? null : null;

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set(operator?.gpuIds ?? []));
  const [saved, setSaved] = useState(false);

  // If we land here for a different operator (or the operator list loads
  // after us), re-sync the selection to that operator's actual access.
  useEffect(() => {
    setSelected(new Set(operator?.gpuIds ?? []));
    setSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operator?.id]);

  const gpuList = gpus ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return gpuList;
    return gpuList.filter((g) => g.name.toLowerCase().includes(q) || g.cluster.toLowerCase().includes(q));
  }, [gpuList, query]);

  function toggle(id: number) {
    setSaved(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSave() {
    if (!operator) {
      toast.error("No operator selected — open this page via an operator's \"GPU Access\" link.");
      return;
    }
    assignGpus(operator.id, Array.from(selected));
    setSaved(true);
    toast.success(`${selected.size} GPU(s) assigned to ${operator.name} successfully.`);
  }

  const selectedGpus = gpuList.filter((g) => selected.has(g.id));
  const totalVram = selectedGpus.reduce((s, g) => s + g.memory_total, 0);
  const initials = operator ? operator.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase() : "—";

  return (
    <div>
      <div className="mb-6">
        <h1 className="page-title">GPU Access</h1>
        <p className="page-subtitle">Assign which GPUs an operator is permitted to schedule jobs on.</p>
      </div>

      {!operator && (
        <div className="font-label-xs text-[11px] rounded-lg px-3 py-2.5 mb-5 flex items-center gap-2 bg-status-warning/10 border border-status-warning/30 text-status-warning">
          <span className="material-symbols-outlined text-[16px]">info</span>
          No operator context — open this page from the "GPU Access" link on an operator's row so assignments save to
          the right person.
          <button onClick={() => navigate("/admin/operators")} className="underline ml-1">
            Go to Operators
          </button>
        </div>
      )}

      <div className="card-surface rounded p-5 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="w-11 h-11 rounded-full bg-surface-container-high flex items-center justify-center font-label-sm text-[13px] text-primary">
            {initials}
          </span>
          <div>
            <p className="font-label-sm text-[13px] text-on-surface">{operator ? operator.name : "Selected Operator"}</p>
            <p className="font-label-xs text-[10px] text-on-surface-variant">
              {operator ? `@${operator.operatorId} · ${operator.role}` : "Choose GPUs to grant scheduling access."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="bg-surface-container-high rounded px-3 py-2 text-center">
            <p className="font-label-sm text-[15px] text-primary">{selected.size}</p>
            <p className="font-label-xs text-[8px] text-on-surface-variant uppercase">GPUs</p>
          </div>
          <div className="bg-surface-container-high rounded px-3 py-2 text-center">
            <p className="font-label-sm text-[15px] text-primary">{totalVram}</p>
            <p className="font-label-xs text-[8px] text-on-surface-variant uppercase">GB VRAM</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div className="relative w-full sm:max-w-xs">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant">
            search
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search GPU or cluster..."
            className="w-full bg-surface-container-lowest border border-outline rounded pl-9 pr-3 py-2.5 font-label-sm text-[12px] text-on-surface outline-none focus:border-primary transition-all"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSelected(new Set(filtered.map((g) => g.id)))}
            className="font-label-xs text-[10px] uppercase px-3 py-2 rounded border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-all"
          >
            Select All
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="font-label-xs text-[10px] uppercase px-3 py-2 rounded border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-all"
          >
            Clear
          </button>
          <button
            onClick={handleSave}
            className="btn-interactive flex items-center gap-2 bg-primary text-on-primary font-label-xs text-[10px] uppercase px-4 py-2 rounded hover:opacity-90 transition-all"
          >
            <span className="material-symbols-outlined text-[14px]">{saved ? "check" : "save"}</span>
            {saved ? "Saved" : "Save Access"}
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="font-label-sm text-[12px] text-on-surface-variant">Loading GPU fleet...</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((gpu) => {
            const isSelected = selected.has(gpu.id);
            return (
              <button
                key={gpu.id}
                onClick={() => toggle(gpu.id)}
                className={`text-left card-surface rounded p-4 transition-all ${isSelected ? "border-primary" : ""}`}
                style={isSelected ? { boxShadow: "0 0 0 1px rgba(255,255,255,0.5)" } : undefined}
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="font-label-sm text-[13px] text-primary">{gpu.name}</p>
                    <p className="font-label-xs text-[9px] text-on-surface-variant/60 uppercase">{gpu.cluster}</p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center border ${
                      isSelected ? "bg-primary border-primary text-on-primary" : "border-outline-variant"
                    }`}
                  >
                    {isSelected && <span className="material-symbols-outlined text-[14px]">check</span>}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-surface-container-high rounded py-1.5">
                    <p className="font-label-xs text-[10px] text-on-surface">{gpu.memory_total}GB</p>
                  </div>
                  <div className="bg-surface-container-high rounded py-1.5">
                    <p className="font-label-xs text-[10px] text-on-surface">{gpu.temperature}°C</p>
                  </div>
                  <div className="bg-surface-container-high rounded py-1.5">
                    <p className="font-label-xs text-[10px] text-on-surface">{gpu.power}W</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {!isLoading && filtered.length === 0 && (
        <div className="card-surface rounded py-16 text-center font-label-sm text-[12px] text-on-surface-variant">
          No GPUs match "{query}".
        </div>
      )}
    </div>
  );
}

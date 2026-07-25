import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import StatCard from "../../components/StatCard";
import { endpoints } from "../../lib/api";
import {
  useOperators,
  createOperator,
  updateOperator,
  removeOperator,
  toggleOperatorStatus,
  isOperatorIdTaken,
  type OperatorRole,
} from "../../lib/operatorStore";

const ROLES: OperatorRole[] = ["Admin", "Operator", "Viewer"];

export default function AdminOperators() {
  const operators = useOperators();
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: gpus } = useQuery({ queryKey: ["gpus"], queryFn: () => endpoints.gpus().then((r) => r.data) });

  function changeRole(id: string, role: OperatorRole) {
    updateOperator(id, { role });
    toast.success("Role updated.");
  }

  function toggleStatus(id: string, name: string, current: string) {
    toggleOperatorStatus(id);
    toast.success(`${name} ${current === "Active" ? "disabled" : "enabled"}.`);
  }

  function doRemove(id: string, name: string) {
    removeOperator(id);
    toast.success(`Removed ${name}.`);
  }

  const activeCount = operators.filter((o) => o.status === "Active").length;
  const adminCount = operators.filter((o) => o.role === "Admin").length;
  const gpuMap = new Map((gpus ?? []).map((g) => [g.id, g]));

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="page-title">Operators</h1>
          <p className="page-subtitle">Create operator logins, assign GPUs, and manage access levels.</p>
        </div>
        <button
          onClick={() => {
            setEditingId(null);
            setModalOpen(true);
          }}
          className="btn-interactive flex items-center gap-2 bg-primary text-on-primary font-label-sm text-[11px] uppercase tracking-wider px-4 py-2.5 rounded hover:opacity-90 transition-all"
        >
          <span className="material-symbols-outlined text-[16px]">person_add</span>
          Add Operator
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Operators" value={operators.length} icon="group" />
        <StatCard label="Active" value={activeCount} icon="check_circle" accent="healthy" />
        <StatCard label="Admins" value={adminCount} icon="shield_person" />
        <StatCard label="GPUs Assigned" value={operators.reduce((s, o) => s + o.gpuIds.length, 0)} icon="memory" />
      </div>

      <div className="card-surface rounded overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-outline-variant bg-surface-container-low">
                <th className="px-5 py-3 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Name</th>
                <th className="px-5 py-3 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Operator ID</th>
                <th className="px-5 py-3 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Role</th>
                <th className="px-5 py-3 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">GPUs</th>
                <th className="px-5 py-3 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Status</th>
                <th className="px-5 py-3 font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {operators.map((op) => (
                <tr key={op.id} className="hover:bg-surface-container transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-surface-container-high flex items-center justify-center font-label-xs text-[10px] text-primary uppercase">
                        {op.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                      </span>
                      <div>
                        <span className="font-label-sm text-[12px] text-on-surface block">{op.name}</span>
                        <span className="font-label-xs text-[9px] text-on-surface-variant/60">{op.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <code className="font-label-xs text-[11px] text-primary bg-surface-container-high px-2 py-1 rounded">
                      {op.operatorId}
                    </code>
                  </td>
                  <td className="px-5 py-3">
                    <select
                      value={op.role}
                      onChange={(e) => changeRole(op.id, e.target.value as OperatorRole)}
                      className="bg-surface-container-lowest border border-outline-variant rounded px-2 py-1 font-label-xs text-[10px] uppercase text-on-surface outline-none focus:border-primary"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className="inline-flex items-center gap-1.5 bg-surface-container-high px-2 py-0.5 rounded font-label-xs text-[10px] text-on-surface"
                      title={op.gpuIds.map((id) => gpuMap.get(id)?.name ?? `#${id}`).join(", ")}
                    >
                      <span className="material-symbols-outlined text-[12px]">memory</span>
                      {op.gpuIds.length}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label-xs text-[9px] uppercase ${
                        op.status === "Active"
                          ? "bg-[#3ddc84]/10 text-[#3ddc84]"
                          : "bg-[#ff6b6b]/10 text-[#ff6b6b]"
                      }`}
                    >
                      <span className={`status-dot ${op.status === "Active" ? "healthy" : "critical"}`} />
                      {op.status}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-3">
                      <button
                        onClick={() => navigate("/admin/gpu-access", { state: { operatorId: op.id } })}
                        className="font-label-xs text-[10px] uppercase text-primary hover:underline"
                      >
                        GPU Access
                      </button>
                      <button
                        onClick={() => {
                          setEditingId(op.id);
                          setModalOpen(true);
                        }}
                        className="font-label-xs text-[10px] uppercase text-on-surface-variant hover:text-on-surface"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => toggleStatus(op.id, op.name, op.status)}
                        className="font-label-xs text-[10px] uppercase text-on-surface-variant hover:text-on-surface"
                      >
                        {op.status === "Active" ? "Disable" : "Enable"}
                      </button>
                      <button
                        onClick={() => doRemove(op.id, op.name)}
                        className="font-label-xs text-[10px] uppercase text-status-critical hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && <OperatorModal editingId={editingId} onClose={() => setModalOpen(false)} />}
    </div>
  );
}

function OperatorModal({ editingId, onClose }: { editingId: string | null; onClose: () => void }) {
  const operators = useOperators();
  const existing = editingId ? operators.find((o) => o.id === editingId) ?? null : null;

  const [operatorId, setOperatorId] = useState(existing?.operatorId ?? "");
  const [password, setPassword] = useState(existing?.password ?? "");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState(existing?.name ?? "");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [role, setRole] = useState<OperatorRole>(existing?.role ?? "Operator");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!operatorId.trim() || !password.trim() || !name.trim()) {
      setError("Operator ID, password, and name are all required.");
      return;
    }
    if (password.trim().length < 4) {
      setError("Password should be at least 4 characters.");
      return;
    }
    if (isOperatorIdTaken(operatorId, existing?.id)) {
      setError(`Operator ID "${operatorId}" is already in use.`);
      return;
    }

    if (existing) {
      updateOperator(existing.id, { operatorId: operatorId.trim(), password, name, email, role });
      toast.success(`Updated ${name}. New credentials are active immediately.`);
    } else {
      createOperator({ operatorId, password, name, email, role });
      toast.success(`Operator "${operatorId}" created successfully — they can sign in now.`);
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[1000] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div className="card-surface rounded-lg w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display-lg text-[16px] text-primary mb-1">{existing ? "Edit Operator" : "Add Operator"}</h2>
        <p className="font-label-xs text-[11px] text-on-surface-variant mb-5">
          {existing
            ? "Update login credentials, role, or contact info."
            : "Creates a real login — the operator can sign in with this ID and password right away."}
        </p>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">
              Operator ID (login username)
            </span>
            <input
              value={operatorId}
              onChange={(e) => setOperatorId(e.target.value)}
              placeholder="operator3"
              className="bg-surface-container-lowest border border-outline-variant rounded px-3 py-2.5 font-label-sm text-[12px] text-on-surface outline-none focus:border-primary"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Password</span>
            <div className="relative">
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                type={showPassword ? "text" : "password"}
                className="w-full bg-surface-container-lowest border border-outline-variant rounded px-3 py-2.5 pr-10 font-label-sm text-[12px] text-on-surface outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant/60 hover:text-on-surface transition-colors"
                tabIndex={-1}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {showPassword ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Full name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jane Doe"
              className="bg-surface-container-lowest border border-outline-variant rounded px-3 py-2.5 font-label-sm text-[12px] text-on-surface outline-none focus:border-primary"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Email</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@byteforce.dev"
              type="email"
              className="bg-surface-container-lowest border border-outline-variant rounded px-3 py-2.5 font-label-sm text-[12px] text-on-surface outline-none focus:border-primary"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label-xs text-[10px] uppercase tracking-wider text-on-surface-variant">Role</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as OperatorRole)}
              className="bg-surface-container-lowest border border-outline-variant rounded px-3 py-2.5 font-label-sm text-[12px] text-on-surface outline-none focus:border-primary"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p className="font-label-xs text-[11px] text-status-critical bg-status-critical/10 border border-status-critical/30 rounded px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="font-label-xs text-[11px] uppercase px-4 py-2.5 rounded border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-interactive bg-primary text-on-primary font-label-xs text-[11px] uppercase px-4 py-2.5 rounded hover:opacity-90 transition-all"
            >
              {existing ? "Save changes" : "Create operator"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

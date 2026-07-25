import { useSyncExternalStore } from "react";

/**
 * Operator directory — persisted to localStorage so it survives refreshes
 * (important for a hackathon demo: judges reloading the page shouldn't lose
 * operators the admin just created).
 *
 * This closes two real gaps that existed before:
 *   1. Admin's "Add Operator" only ever created an in-memory name/email row
 *      with no login id/password and no way to actually assign real GPUs.
 *   2. The operator Sign-in page accepted ANY username/password — it never
 *      checked against what the admin had actually configured, so a
 *      freshly-created operator's password never mattered.
 */

export type OperatorRole = "Admin" | "Operator" | "Viewer";
export type OperatorStatus = "Active" | "Disabled";

export interface OperatorRecord {
  id: string; // internal record id
  operatorId: string; // login username, e.g. "operator1"
  password: string;
  name: string;
  email: string;
  role: OperatorRole;
  gpuIds: number[]; // GPUs this operator is allowed to schedule on
  status: OperatorStatus;
  createdAt: string;
}

const STORAGE_KEY = "clustermind_operators_v1";
const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((l) => l());
}

function seedDefaults(): OperatorRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: "1",
      operatorId: "operator1",
      password: "operator123",
      name: "Abiur Rahman Abir",
      email: "abir@byteforce.dev",
      role: "Operator",
      gpuIds: [1, 2],
      status: "Active",
      createdAt: now,
    },
    {
      id: "2",
      operatorId: "operator2",
      password: "operator123",
      name: "Seyam Ahmed",
      email: "seyam@byteforce.dev",
      role: "Operator",
      gpuIds: [3, 4],
      status: "Active",
      createdAt: now,
    },
    {
      id: "3",
      operatorId: "guest",
      password: "guest123",
      name: "Guest Viewer",
      email: "guest@clustermind.ai",
      role: "Viewer",
      gpuIds: [],
      status: "Disabled",
      createdAt: now,
    },
  ];
}

// Module-level cache so `load()` (used directly as useSyncExternalStore's
// getSnapshot) returns a REFERENTIALLY STABLE array when nothing changed.
// Without this, every render would re-parse localStorage into a brand-new
// array, React would see a "different" snapshot on every check, and
// useSyncExternalStore would re-render in an infinite loop — which is
// exactly what was crashing the Admin > Operators screen to a blank/black
// page. See lib/useMyJobs.ts for the same pattern done correctly.
let cache: OperatorRecord[] | null = null;

function readFromStorage(): OperatorRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // fall through to reseed
  }
  const seeded = seedDefaults();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function load(): OperatorRecord[] {
  if (cache === null) cache = readFromStorage();
  return cache;
}

function persist(list: OperatorRecord[], notify = true) {
  cache = list;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  if (notify) emitChange();
}

export function getOperators(): OperatorRecord[] {
  return load();
}

export function createOperator(data: {
  operatorId: string;
  password: string;
  name: string;
  email: string;
  role: OperatorRole;
  gpuIds?: number[];
}): OperatorRecord {
  const list = load();
  const record: OperatorRecord = {
    id: String(Date.now()),
    operatorId: data.operatorId.trim(),
    password: data.password,
    name: data.name.trim() || data.operatorId.trim(),
    email: data.email.trim(),
    role: data.role,
    gpuIds: data.gpuIds ?? [],
    status: "Active",
    createdAt: new Date().toISOString(),
  };
  persist([...list, record]);
  return record;
}

export function updateOperator(id: string, patch: Partial<OperatorRecord>) {
  const list = load();
  persist(list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
}

export function removeOperator(id: string) {
  const list = load();
  persist(list.filter((o) => o.id !== id));
}

export function toggleOperatorStatus(id: string) {
  const list = load();
  persist(list.map((o) => (o.id === id ? { ...o, status: o.status === "Active" ? "Disabled" : "Active" } : o)));
}

/** Assigns the given GPU ids to an operator, replacing their previous access list. */
export function assignGpus(id: string, gpuIds: number[]) {
  const list = load();
  persist(list.map((o) => (o.id === id ? { ...o, gpuIds } : o)));
}

export function isOperatorIdTaken(operatorId: string, excludeId?: string): boolean {
  return load().some(
    (o) => o.operatorId.toLowerCase() === operatorId.trim().toLowerCase() && o.id !== excludeId
  );
}

/** Real credential check used by the operator Sign-in page. */
export function authenticateOperator(operatorId: string, password: string): OperatorRecord | null {
  const list = load();
  const found = list.find(
    (o) => o.operatorId.toLowerCase() === operatorId.trim().toLowerCase() && o.password === password
  );
  if (!found) return null;
  if (found.status === "Disabled") return null;
  return found;
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function useOperators(): OperatorRecord[] {
  return useSyncExternalStore(subscribe, load, load);
}

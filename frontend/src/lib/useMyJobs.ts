import { useCallback, useSyncExternalStore } from "react";

/**
 * Tracks which job IDs *this browser* has submitted, persisted to
 * localStorage so the list survives page navigation and reloads — fixes the
 * "submit a job, switch page, and lose track of it" problem. The live status
 * of each job is still fetched fresh from the backend; this only remembers
 * *which* jobs belong to the current operator's session.
 */
const KEY = "clustermind_my_job_ids";
const MAX_TRACKED = 25;
const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((l) => l());
}

function read(): number[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "number") : [];
  } catch {
    return [];
  }
}

function write(ids: number[]) {
  localStorage.setItem(KEY, JSON.stringify(ids.slice(0, MAX_TRACKED)));
  emitChange();
}

export function trackJobId(id: number) {
  const current = read();
  write([id, ...current.filter((x) => x !== id)]);
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

let cached: number[] = read();
function getSnapshot() {
  const next = read();
  // Keep referential stability when unchanged so useSyncExternalStore doesn't loop.
  if (next.length === cached.length && next.every((v, i) => v === cached[i])) {
    return cached;
  }
  cached = next;
  return cached;
}

export function useMyJobIds() {
  const ids = useSyncExternalStore(subscribe, getSnapshot);
  const clear = useCallback(() => write([]), []);
  const untrack = useCallback((id: number) => write(read().filter((x) => x !== id)), []);
  return { jobIds: ids, clear, untrack };
}

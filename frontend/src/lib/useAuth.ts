import { useSyncExternalStore } from "react";

const OP_KEY = "clustermind_operator_session";
const ADMIN_KEY = "clustermind_admin_session";
const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((l) => l());
}

// ---- Operator session ----
export function login(operatorId: string) {
  sessionStorage.setItem(OP_KEY, operatorId || "OPERATOR-01");
  emitChange();
}

export function logout() {
  sessionStorage.removeItem(OP_KEY);
  emitChange();
}

// ---- Admin session ----
const ADMIN_CREDENTIALS = { username: "admin", password: "admin123" };

export function adminLogin(username: string, password: string): boolean {
  const ok =
    username.trim().toLowerCase() === ADMIN_CREDENTIALS.username &&
    password === ADMIN_CREDENTIALS.password;
  if (ok) {
    sessionStorage.setItem(ADMIN_KEY, username || "admin");
    emitChange();
  }
  return ok;
}

export function adminLogout() {
  sessionStorage.removeItem(ADMIN_KEY);
  emitChange();
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function getOpSnapshot() {
  return sessionStorage.getItem(OP_KEY);
}

function getAdminSnapshot() {
  return sessionStorage.getItem(ADMIN_KEY);
}

export function useAuth() {
  const operatorId = useSyncExternalStore(subscribe, getOpSnapshot);
  return { isAuthenticated: !!operatorId, operatorId };
}

export function useAdminAuth() {
  const adminId = useSyncExternalStore(subscribe, getAdminSnapshot);
  return { isAdminAuthenticated: !!adminId, adminId };
}

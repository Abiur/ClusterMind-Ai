import { useSyncExternalStore } from "react";

const KEY = "clustermind_notifications_enabled";
const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((l) => l());
}

export function getNotificationsEnabled(): boolean {
  const raw = localStorage.getItem(KEY);
  return raw === null ? true : raw === "true";
}

export function setNotificationsEnabled(enabled: boolean) {
  localStorage.setItem(KEY, String(enabled));
  emitChange();
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function useNotificationsEnabled() {
  return useSyncExternalStore(subscribe, getNotificationsEnabled);
}

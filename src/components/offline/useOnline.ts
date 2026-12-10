"use client";

import { useSyncExternalStore } from "react";
import { QUEUE_EVENT, readQueue, type PendingOp } from "@/lib/offline/queue";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

let cache: { raw: string | null; ops: PendingOp[] } = { raw: null, ops: [] };
function snapshotQueue() {
  const raw = localStorage.getItem("station-piste:file-hors-ligne");
  if (raw !== cache.raw) cache = { raw, ops: readQueue() };
  return cache.ops;
}
const EMPTY: PendingOp[] = [];
function subscribeQueue(cb: () => void) {
  window.addEventListener(QUEUE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(QUEUE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useQueue() {
  return useSyncExternalStore(subscribeQueue, snapshotQueue, () => EMPTY);
}

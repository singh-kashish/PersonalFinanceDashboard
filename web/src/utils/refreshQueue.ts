// src/utils/refreshQueue.ts
type PendingRequestCallback = (token: string | null) => void;

export const MAX_PENDING_REQUESTS = 100;

let isRefreshing = false;
let pendingRequests: PendingRequestCallback[] = [];

export const refreshQueue = {
  get isRefreshing() {
    return isRefreshing;
  },
  setRefreshing(value: boolean) {
    isRefreshing = value;
  },
  push(cb: PendingRequestCallback) {
    if (pendingRequests.length >= MAX_PENDING_REQUESTS) {
      cb(null);
      return;
    }
    pendingRequests.push(cb);
  },
  process(token: string | null) {
    const callbacks = pendingRequests;
    pendingRequests = [];
    for (const cb of callbacks) {
      try {
        cb(token);
      } catch {
        // Isolate callback failures so remaining queued requests settle cleanly.
      }
    }
  },
  clear() {
    pendingRequests = [];
    isRefreshing = false;
  },
};

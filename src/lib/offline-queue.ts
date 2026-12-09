export type QueuedAction = {
  id: string;
  kind: string;
  payload: unknown;
  createdAt: number;
  attempts: number;
};

const KEY = 'gc:offline-queue';

export function readQueue(): QueuedAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedAction[]) : [];
  } catch {
    return [];
  }
}

export function writeQueue(q: QueuedAction[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(q));
  } catch {
    /* ignore quota errors */
  }
}

export function enqueue(kind: string, payload: unknown): QueuedAction {
  const action: QueuedAction = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind,
    payload,
    createdAt: Date.now(),
    attempts: 0,
  };
  const q = readQueue();
  q.push(action);
  writeQueue(q);
  return action;
}

export function removeQueued(id: string) {
  writeQueue(readQueue().filter((a) => a.id !== id));
}

export function clearQueue() {
  writeQueue([]);
}

export function pendingCount(): number {
  return readQueue().length;
}

type Processor = (action: QueuedAction) => Promise<void>;
const processors = new Map<string, Processor>();

export function registerProcessor(kind: string, fn: Processor) {
  processors.set(kind, fn);
}

export function unregisterProcessor(kind: string) {
  processors.delete(kind);
}

export async function drainQueue(): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  const q = readQueue();
  for (const action of q) {
    const fn = processors.get(action.kind);
    if (!fn) continue;
    try {
      await fn(action);
      removeQueued(action.id);
      done++;
    } catch {
      failed++;
      const current = readQueue();
      const idx = current.findIndex((a) => a.id === action.id);
      if (idx >= 0) {
        current[idx].attempts = (current[idx].attempts || 0) + 1;
        writeQueue(current);
      }
      break;
    }
  }
  return { done, failed };
}

export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('offline')
  );
}

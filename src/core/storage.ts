/** Key-value storage that never throws: private mode, blocked cookies and full quotas fall back to memory. */
export interface KeyValue { get(key: string): string | null; set(key: string, value: string): boolean; remove(key: string): void }

export function makeStorage(backend: () => Storage | undefined = () => globalThis.localStorage): KeyValue {
  const memory = new Map<string, string>();
  let real: Storage | null = null;
  try {
    const s = backend();
    if (s) { s.setItem('__probe', '1'); s.removeItem('__probe'); real = s; }
  } catch { real = null; }
  return {
    get: (k) => { try { const v = real?.getItem(k); if (v !== undefined && v !== null) return v; } catch { /* fall through to memory */ } return memory.get(k) ?? null; },
    set: (k, v) => { memory.set(k, v); try { if (real) { real.setItem(k, v); return true; } } catch { /* kept in memory for this session */ } return false; },
    remove: (k) => { memory.delete(k); try { real?.removeItem(k); } catch { /* nothing stored */ } },
  };
}

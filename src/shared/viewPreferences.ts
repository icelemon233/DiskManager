type StorageKey =
  | 'disk-layout'
  | 'disk-table-width'
  | 'disk-table-height'
  | 'disk-table-columns'
  | 'disk-sidebar-pinned';

const listeners = new Set<() => void>();
const unreadable = new Set<StorageKey>();
let unavailable = false;
function failed() {
  if (unavailable) return;
  unavailable = true;
  for (const listener of listeners) listener();
}

export function onViewPreferenceFailure(listener: () => void) {
  listeners.add(listener);
  if (unavailable) listener();
  return () => {
    listeners.delete(listener);
  };
}

export function readViewPreference(key: StorageKey): string | null {
  try {
    const value = window.localStorage.getItem(key);
    unreadable.delete(key);
    return value;
  } catch {
    unreadable.add(key);
    failed();
    return null;
  }
}

export function readDimension(key: 'disk-table-width' | 'disk-table-height', fallback: number) {
  const value = Number(readViewPreference(key));
  return Number.isFinite(value) && value > 0 && value <= 8192 ? value : fallback;
}

export function saveViewPreference(key: StorageKey, value: string) {
  if (unreadable.has(key)) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    failed();
  }
}

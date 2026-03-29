export function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function readLocalJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  return safeParseJson<T>(window.localStorage.getItem(key));
}

export function writeLocalJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function removeLocal(key: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(key);
}


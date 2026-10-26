import { useEffect, useState } from "react";

function readFlag(key: string): boolean | null {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === "1") return true;
    if (stored === "0") return false;
  } catch {
    // ignore
  }
  return null;
}

/** Boolean state persisted to localStorage as "1"/"0". `key` must be stable. */
export function usePersistedFlag(key: string, fallback: boolean) {
  const [value, setValue] = useState(() => readFlag(key) ?? fallback);

  useEffect(() => {
    try {
      window.localStorage.setItem(key, value ? "1" : "0");
    } catch {
      // ignore
    }
  }, [key, value]);

  return [value, setValue] as const;
}

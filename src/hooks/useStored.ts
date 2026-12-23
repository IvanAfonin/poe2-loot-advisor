import { useEffect, useState } from "react";

/** React state that survives a restart. New fields in `initial` are added to older saved objects. */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved === null) return initial;
      const parsed = JSON.parse(saved) as T;
      const isObject = typeof initial === "object" && initial !== null && !Array.isArray(initial);
      return isObject ? { ...initial, ...parsed } : parsed;
    } catch {
      return initial;
    }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value]);
  return [value, setValue] as const;
}

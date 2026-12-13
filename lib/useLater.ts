"use client";
import { useEffect, useRef } from "react";

/**
 * Runs `fn` with the last value once nothing new has come for `ms`, so a burst of clicks saves once. `flush` runs a
 * waiting one now; leaving the screen runs it too, so nothing clicked is lost.
 */
export function useLater<T>(fn: (v: T) => void, ms = 300) {
  const f = useRef(fn);
  f.current = fn;
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const v = useRef<{ x: T } | null>(null);
  const flush = () => { if (t.current) clearTimeout(t.current); t.current = null; const w = v.current; v.current = null; if (w) f.current(w.x); };
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { set: (x: T) => { v.current = { x }; if (t.current) clearTimeout(t.current); t.current = setTimeout(flush, ms); }, flush };
}


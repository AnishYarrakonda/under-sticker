import { useEffect, useRef, useState } from "react";
import { money } from "./data";

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts from the old number to the new one over `ms`, calling `draw` on each frame. */
export function roll(from: number, to: number, draw: (n: number) => void, ms = 650) {
  if (from === to || still()) { draw(to); return () => {}; }
  let id = 0;
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / ms);
    draw(from + (to - from) * (1 - (1 - k) ** 3));
    if (k < 1) id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

export default function Rolling({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useEffect(() => roll(last.current, value, (n) => { last.current = n; setShown(n); }), [value]);
  return <>{money(shown)}</>;
}

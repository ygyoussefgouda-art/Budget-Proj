import { useEffect, useRef, useState } from 'react';

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * 2.7.0: a money figure that counts to its new value (ease-out, ~420 ms) when it changes while on screen,
 * so a save is felt on Home ("4,415 → 4,330"). No animation on the first value, when `resetKey` changes
 * (another month), or with reduced motion. In-between values are whole units; the last frame is exact.
 * `value` is null while the data is loading.
 */
export function useCountTo(value: number | null, resetKey: string, ms = 420): number | null {
  const [shown, setShown] = useState(value);
  const from = useRef<number | null>(value);
  const key = useRef(resetKey);
  const frame = useRef(0);

  useEffect(() => {
    cancelAnimationFrame(frame.current);
    const start = from.current;
    if (value === null || start === null || key.current !== resetKey || start === value || reducedMotion()) {
      key.current = resetKey;
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = p < 1 ? Math.round((start + (value - start) * eased) / 100) * 100 : value;
      from.current = v;
      setShown(v);
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [value, resetKey, ms]);

  return shown;
}

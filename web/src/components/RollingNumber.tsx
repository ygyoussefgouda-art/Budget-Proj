import { useLayoutEffect, useRef } from 'react';
import { bareNumber, digitsOf, rollRun, sizeOf } from '../domain/roll';
import { reducedMotion } from '../motion';

/**
 * 5.7.0 (owner's pick): when the amount changes on screen, each digit that changed rolls to its new value, down when the
 * money falls and up when it grows. The text in the page is always just the new amount: the digits passing by are
 * drawn by CSS (`data-run`), so screen readers, copying and tests never see them.
 */
export function RollingNumber({ text: formatted }: { text: string }) {
  const text = bareNumber(formatted);
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(text);
  useLayoutEffect(() => {
    const was = last.current;
    last.current = text;
    const cells = [...(ref.current?.querySelectorAll<HTMLElement>('.roll-d > i') ?? [])].reverse();
    if (was === text || reducedMotion() || !cells[0]?.animate) return;
    const before = digitsOf(was);
    const now = digitsOf(text);
    const down = sizeOf(text) < sizeOf(was);
    const rolling: Animation[] = [];
    cells.forEach((cell, place) => {
      const run = rollRun(before[place] ?? 0, now[place], down);
      if (!run.length) return;
      cell.dataset.run = (down ? [...run].reverse() : run).join('\n');
      cell.classList.toggle('is-down', down);
      const a = cell.animate([{ transform: `translateY(${(down ? -1 : 1) * run.length * 100}%)` }, { transform: 'none' }], {
        duration: 500 + (cells.length - 1 - place) * 60,
        easing: 'cubic-bezier(.16, 1, .3, 1)',
      });
      rolling.push(a);
      a.finished.then(() => delete cell.dataset.run, () => undefined);
    });
    return () => {
      rolling.forEach((a) => a.cancel());
      cells.forEach((cell) => delete cell.dataset.run);
    };
  }, [text]);

  // Keyed from the end, so the ones stay the ones when the amount gets a digit longer.
  return (
    <span ref={ref} className="roll" dir="ltr">
      {[...text].map((c, i) =>
        /\d/.test(c) ? (
          <span key={i - text.length} className="roll-d">
            <i>{c}</i>
          </span>
        ) : (
          <span key={i - text.length}>{c}</span>
        ),
      )}
    </span>
  );
}

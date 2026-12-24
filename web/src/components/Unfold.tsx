import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { reducedMotion } from '../motion';

/**
 * 6.0.0: a part of the page that folds open and closed, pushing what is under it along instead of making it jump (search
 * and filters on Expenses). Closed, its content is gone from the page. Open from the start, it is simply there.
 */
export function Unfold({ open, children }: { open: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  const running = useRef<Animation | null>(null);
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);

  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    const el = ref.current;
    if (!el?.animate || reducedMotion()) {
      if (!open) setKept(false);
      return;
    }
    // Tapped again half way: carry on from where it is
    const now = running.current ? el.offsetHeight : open ? 0 : el.offsetHeight;
    const faded = running.current ? getComputedStyle(el).opacity : open ? '0' : '1';
    running.current?.cancel();
    const full = el.offsetHeight;
    el.style.overflow = 'clip'; // only while it moves: a focus ring may stand outside it
    const a = el.animate(
      [{ height: `${now}px`, opacity: faded }, { height: `${open ? full : 0}px`, opacity: open ? 1 : 0 }],
      { duration: open ? 260 : 190, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' },
    );
    running.current = a;
    a.finished.then(
      () => {
        running.current = null;
        a.cancel();
        el.style.overflow = '';
        if (!open) setKept(false);
      },
      () => undefined,
    );
  }, [open]);

  if (!open && !kept) return null;
  return (
    <div ref={ref} className="unfold" inert={!open}>
      {children}
    </div>
  );
}

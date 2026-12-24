import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { TIDE_LINES, WAVE_WIDTH, wavePath } from '../domain/tide';
import { reducedMotion } from '../motion';

const LINES = TIDE_LINES.map((l) => ({ ...l, d: wavePath(l.height) }));

/** Its distance from the form (.login-sea margin-top) */
const GAP = 4;

/** When the form above gets longer or shorter (Create account, reset), the shore glides there instead of jumping. */
function useShore(ref: React.RefObject<HTMLDivElement | null>) {
  const shore = useRef<number | null>(null);
  const running = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const sea = ref.current;
    const form = sea?.previousElementSibling as HTMLElement | null;
    if (!sea || !form) return;
    const was = shore.current;
    const now = form.offsetTop + form.offsetHeight; // the form's end, so a glide under way doesn't change the answer
    shore.current = now;
    if (was === null || Math.abs(now - was) < 3 || !sea.animate || reducedMotion()) return;
    const from = was + (running.current ? parseFloat(getComputedStyle(sea).marginTop) - GAP : 0) - now;
    running.current?.cancel();
    // The margin, not a transform: the water keeps reaching the bottom of the screen all the way
    const a = sea.animate([{ marginTop: `${from + GAP}px` }, { marginTop: `${GAP}px` }], { duration: 520, easing: 'cubic-bezier(.3, 1, .4, 1)' });
    running.current = a;
    const done = () => {
      if (running.current === a) running.current = null;
    };
    a.finished.then(done, done);
  });
}

/**
 * 6.0.0 (owner's pick): the water at the bottom of the sign-in screens. It rises as the form is filled in (`filled`
 * 0..1). It has its own place under the form, so it never covers a field, also with the keyboard open.
 */
export function LoginSea({ filled, children }: { filled: number; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useShore(ref);
  return (
    <div ref={ref} className="login-sea">
      <div className="tide-water" style={{ transform: `translateY(${((1 - Math.max(0, Math.min(1, filled))) * 34 + 4).toFixed(1)}%)` }} aria-hidden="true">
        <div className="login-waves">
          {LINES.map((l, i) => (
            <svg key={l.y} className="tide-drift" width={WAVE_WIDTH} height={28} fill="none" style={{ top: l.y, opacity: l.opacity, animationDuration: `${l.seconds}s`, animationDelay: `${-i * 7}s` }}>
              {i === 0 && <path className="tide-air" d={`${l.d}V-6H0z`} />}
              <path className="tide-line" d={l.d} strokeWidth={l.width} />
            </svg>
          ))}
        </div>
      </div>
      <div className="login-shore">{children}</div>
    </div>
  );
}

import type { CSSProperties } from 'react';
import { WAVE_WIDTH, wavePath, type WaveLine } from '../domain/tide';

/**
 * 6.1.9, "Deep water, free lines" (owner's pick): three depths of the theme's water, each with a line that moves on its
 * own. A deeper line lightens the water above it, so the theme's gradient shows through and there is no seam; the edge
 * lies on top (z-index) and paints the air over whatever stands above it. It is still first in the page, because the
 * lists give each tank's edge its own start (:first-child in styles.css).
 */
export function Waves({ lines }: { lines: WaveLine[] }) {
  return lines.map((l, i) => {
    const d = wavePath(l.height, l.swell, l.shift);
    const style = {
      top: l.y,
      zIndex: i === 0 ? 1 : undefined,
      '--swell': `${l.swell}px`,
      '--bob': `${l.bob}px`,
      animationDuration: l.bob ? `${l.seconds}s, ${l.bobSeconds}s` : `${l.seconds}s`,
      animationDirection: l.back ? 'reverse, alternate' : undefined,
      animationDelay: i === 0 ? undefined : `${-i * 7}s`,
    } as CSSProperties;
    return (
      <svg key={l.y} className={`tide-drift ${l.bob ? 'is-bobbing' : ''}`} width={WAVE_WIDTH} height={28} fill="none" style={style}>
        {i === 0 ? <path className="tide-air" d={`${d}V-10H0z`} /> : <path className={`tide-shade is-${i}`} d={`${d}V${-2 - l.y}H0z`} />}
        <path className="tide-line" d={d} strokeWidth={l.width} strokeOpacity={l.opacity} />
      </svg>
    );
  });
}

import { t } from '../i18n';
/** Small dependency-free SVG charts. */
import { useId, type ReactNode } from 'react';

/*
 * 3.12.0 (owner chose "charts draw in", quiet and quick): the donut sweeps round from the top, bars grow from
 * their base and the savings line draws itself, once when the chart appears (not when its numbers refresh).
 * Pure CSS (classes below, keyframes in styles.css), so reduced motion simply shows the finished chart.
 */
export function Donut({ values, colors, size = 150, thickness = 22, children }: { values: number[]; colors: string[]; size?: number; thickness?: number; children?: ReactNode }) {
  const total = values.reduce((s, v) => s + v, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const mask = `donut-sweep-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  let offset = 0;
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('Spending by category')}>
        <defs>
          <mask id={mask}>
            <circle
              className="donut-sweep"
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#fff"
              strokeWidth={thickness + 2}
              pathLength={1}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          </mask>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--card2)' }} strokeWidth={thickness} />
        <g mask={`url(#${mask})`}>
        {total > 0 &&
          values.map((v, i) => {
            const len = (v / total) * c;
            // 3.6.9 (critique: neighbouring slices in close tones blurred together): a 2px gap between slices
            // (when there is more than one, and the slice is big enough to keep a visible arc)
            const gap = values.filter((x) => x > 0).length > 1 && len > 6 ? 2 : 0;
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={colors[i % colors.length]}
                strokeWidth={thickness}
                strokeDasharray={`${len - gap} ${c - len + gap}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            offset += len;
            return el;
          })}
        </g>
      </svg>
      <div className="donut-center">{children}</div>
    </div>
  );
}

/** Pairs of bars per month (spent vs saved). */
export function PairBars({ a, b, labels, colorA, colorB, height = 180 }: { a: number[]; b: number[]; labels: string[]; colorA: string; colorB: string; height?: number }) {
  const max = Math.max(1, ...a, ...b);
  const n = labels.length;
  const w = 320;
  const slot = w / n;
  const bw = Math.min(8, slot / 3);
  const chartH = height - 18;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} role="img" aria-label={t('Monthly spending vs savings')}>
      {labels.map((l, i) => {
        const x = i * slot + slot / 2;
        const ha = (Math.max(0, a[i]) / max) * (chartH - 4);
        const hb = (Math.max(0, b[i]) / max) * (chartH - 4);
        return (
          <g key={i}>
            <rect className="chart-bar" x={x - bw - 1} y={chartH - ha} width={bw} height={ha} rx={bw / 2} style={{ fill: colorA }} />
            <rect className="chart-bar" x={x + 1} y={chartH - hb} width={bw} height={hb} rx={bw / 2} style={{ fill: colorB }} />
            <text x={x} y={height - 3} textAnchor="middle" fontSize="10" style={{ fill: 'var(--mute)' }}>
              {l}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** One bar per label (e.g. average spending per weekday). The highest bar gets `highlightColor`. */
export function Bars({
  values,
  labels,
  color,
  highlightColor,
  ariaLabel,
  height = 160,
}: {
  values: number[];
  labels: string[];
  color: string;
  highlightColor?: string;
  ariaLabel: string;
  height?: number;
}) {
  const max = Math.max(1, ...values);
  const top = Math.max(...values);
  const w = 320;
  const slot = w / labels.length;
  const bw = Math.min(26, slot * 0.55);
  const chartH = height - 18;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} role="img" aria-label={ariaLabel}>
      {labels.map((l, i) => {
        const x = i * slot + slot / 2;
        const h = (Math.max(0, values[i]) / max) * (chartH - 4);
        const fill = highlightColor && top > 0 && values[i] === top ? highlightColor : color;
        return (
          <g key={i}>
            <rect className="chart-bar" x={x - bw / 2} y={chartH - h} width={bw} height={h} rx={Math.min(4, bw / 2)} style={{ fill }} />
            <text x={x} y={height - 3} textAnchor="middle" fontSize="12" style={{ fill: 'var(--mute)' }}>
              {l}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Balance over time; the top of the chart is max(target, highest balance). */
export function LineArea({ points, max, color, height = 160 }: { points: number[]; max: number; color: string; height?: number }) {
  if (points.length < 2) return null;
  const w = 320;
  const pad = 6;
  const top = Math.max(1, max) * 1.05;
  const xy = points.map((p, i) => [pad + (i / (points.length - 1)) * (w - pad * 2), height - pad - (Math.max(0, p) / top) * (height - pad * 2)]);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${xy[xy.length - 1][0].toFixed(1)},${height - pad} L${xy[0][0].toFixed(1)},${height - pad} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} role="img" aria-label={t('Savings balance over time')}>
      <path className="chart-area" d={area} style={{ fill: color }} fillOpacity={0.12} />
      <path className="chart-line" pathLength={1} d={line} fill="none" style={{ stroke: color }} strokeWidth={2.5} strokeLinejoin="round" />
      {xy.map(([x, y], i) => (
        <circle className="chart-dot" key={i} cx={x} cy={y} r={3} style={{ fill: color }} />
      ))}
    </svg>
  );
}

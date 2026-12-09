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

/** "25k", "12.5k", "1.2M": amounts in minor units, short, for a chart's scale. Western digits (charts are drawn LTR). */
export const compactMoney = (minor: number) =>
  new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(minor / 100).toLowerCase();

/**
 * Pairs of bars per month (spent vs saved). 4.1.4 (owner picked "clearer chart"): two faint guide lines with amounts,
 * the current month in bold with a dot, and the biggest saving labelled. Spent stays neutral; only saved uses the accent.
 */
export function PairBars({
  a,
  b,
  labels,
  colorA,
  colorB,
  height = 180,
  current = -1,
  peakText,
}: {
  a: number[];
  b: number[];
  labels: string[];
  colorA: string;
  colorB: string;
  height?: number;
  /** Index of the month we're in (when it's in this chart). */
  current?: number;
  /** Words for the biggest saving, like "25,000 saved"; nothing when nothing was saved. */
  peakText?: (amount: number) => string;
}) {
  const max = Math.max(1, ...a, ...b);
  const n = labels.length;
  const w = 320;
  const slot = w / n;
  const bw = Math.min(8, slot / 3);
  const chartH = height - 18;
  const peak = b.reduce((best, v, i) => (v > (b[best] ?? 0) ? i : best), 0);
  const showPeak = !!peakText && (b[peak] ?? 0) > 0;
  // 5.0.7: room above the bars for the peak label
  const top = showPeak ? 16 : 4;
  const y = (v: number) => chartH - (Math.max(0, v) / max) * (chartH - top);
  const hasData = a.some((v) => v > 0) || b.some((v) => v > 0);
  // 5.0.7: the peak label sits above every bar it spans (it used to sit beside the bar and could land on the
  // neighbouring month's spending bar). Width is estimated from the text (9px bold ≈ 5.2px a character).
  let peakX = 0;
  let peakY = 0;
  if (showPeak) {
    const label = peakText!(b[peak]);
    const half = (label.length * 5.2) / 2 + 2;
    // keep clear of the guide-line amounts on the right edge
    peakX = Math.min(w - 34 - half, Math.max(half, peak * slot + slot / 2));
    let topY = chartH;
    for (let i = 0; i < n; i++) {
      const cx = i * slot + slot / 2;
      if (cx + bw + 1 >= peakX - half && cx - bw - 1 <= peakX + half) topY = Math.min(topY, y(a[i]), y(b[i]));
    }
    peakY = Math.max(10, topY - 4);
  }
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} role="img" aria-label={t('Monthly spending vs savings')}>
      {hasData && (
        <g className="chart-grid" aria-hidden="true">
          {[max, max / 2].map((v) => (
            <g key={v}>
              <line x1={0} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="2 4" />
              <text x={w - 2} y={y(v) + 11} textAnchor="end" fontSize="9" style={{ fill: 'var(--mute)' }}>
                {compactMoney(v)}
              </text>
            </g>
          ))}
          <line x1={0} x2={w} y1={chartH} y2={chartH} stroke="var(--line)" />
        </g>
      )}
      {labels.map((l, i) => {
        const x = i * slot + slot / 2;
        const ya = y(a[i]);
        const yb = y(b[i]);
        const now = i === current;
        return (
          <g key={i}>
            <rect className="chart-bar" x={x - bw - 1} y={ya} width={bw} height={chartH - ya} rx={bw / 2} style={{ fill: colorA }} />
            <rect className="chart-bar" x={x + 1} y={yb} width={bw} height={chartH - yb} rx={bw / 2} style={{ fill: colorB }} />
            {now && <circle cx={x} cy={height - 14} r={2} style={{ fill: 'var(--accent-text)' }} />}
            <text x={x} y={height - 2} textAnchor="middle" fontSize="10" fontWeight={now ? 800 : undefined} style={{ fill: now ? 'var(--text)' : 'var(--mute)' }}>
              {l}
            </text>
          </g>
        );
      })}
      {showPeak && (
        // Above the bars it spans, centred on the peak month and kept inside the chart.
        <text
          x={peakX}
          y={peakY}
          textAnchor="middle"
          fontSize="9"
          fontWeight={700}
          className="chart-peak"
          style={{ fill: 'var(--accent-text)' }}
        >
          {/* The chart is left-to-right; an Arabic label goes in a right-to-left isolate so "2k" stays whole */}
          {document.documentElement.dir === 'rtl' ? `⁧${peakText!(b[peak])}⁩` : peakText!(b[peak])}
        </text>
      )}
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

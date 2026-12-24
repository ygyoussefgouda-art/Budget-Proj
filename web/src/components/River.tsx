import { useId } from 'react';
import { riverLayout, streamPath, streams, type Stream } from '../domain/river';
import { t } from '../i18n';
import { thisMonth, useApp } from '../state';
import { Empty, PageSum } from './ui';

const X = 210;
/** Only a little lighter each time, so neighbours can be told apart and all of them read as water. */
const SHADE = [1, 0.92, 0.84, 0.76];

/**
 * 6.1.0 (owner's pick): the month's money as a river that splits into where it went. It replaced the ring ("Where it
 * went"). The picture is decoration: every stream's name and amount is text beside its end.
 */
export function River() {
  const { summary: s, fmt, dataMonth: month, startDay } = useApp();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!s || !month) return null;
  const list = streams(s);
  const went = s.spending + Math.max(0, s.netSaved) + s.repaid;
  if (!went) return <Empty text={t('No expenses logged in this month.')} />;

  const label = (x: Stream) =>
    x.kind === 'category' ? <bdi>{x.name}</bdi>
      : x.kind === 'rest' ? t('Everything else')
        : x.kind === 'saved' ? t('Savings')
          : x.kind === 'repaid' ? t('Loans paid back')
            : month === thisMonth(startDay) ? t('Still here') : t('Left over');
  const over = s.income > 0 && s.moneyLeft < 0;
  const note = [
    s.income <= 0 ? t('went out, and this is where') : over ? t('came in, and {amount} more than that went out', { amount: fmt(-s.moneyLeft) }) : t('came in, and this is where it went'),
    s.netSaved < 0 ? t('{amount} of it came out of savings', { amount: fmt(-s.netSaved) }) : '',
  ].filter(Boolean).join(' · ');
  const { height, streams: at } = riverLayout(list.map((x) => x.amount));

  return (
    <section aria-label={t('Where it went')}>
      <PageSum value={s.income > 0 ? s.income : went} format={fmt} note={note} />
      <div key={month} className="river" style={{ height }}>
        <svg viewBox={`0 0 ${X} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id}>
              <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--band) 88%, #fff)' }} />
              <stop offset="1" style={{ stopColor: 'var(--band)' }} />
            </linearGradient>
          </defs>
          {at.map((p, i) => (
            <g key={i}>
              <path d={streamPath(p, X)} fill={`url(#${id})`} opacity={list[i].kind === 'left' ? 1 : SHADE[i % SHADE.length]} />
              <path className="river-end" d={`M${X} ${p.to}v${p.h}`} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
        <ul>
          {list.map((x, i) => (
            <li key={i} style={{ top: at[i].to + at[i].h / 2, '--i': i } as React.CSSProperties}>
              <span>{label(x)}</span>
              <strong>{fmt(x.amount)}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

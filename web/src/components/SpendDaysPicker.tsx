import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { ALL_DAYS } from '../domain/calc';
import { getLang, locale, t, tServer } from '../i18n';
import { useApp, type User } from '../state';

/** Saturday first, as in Reports' weekday chart (0 = Sunday … 6 = Saturday). */
const ORDER = [6, 0, 1, 2, 3, 4, 5];
/** Arabic's own short names ("الأربعاء" doesn't fit a seventh of a phone), Sunday first. */
const AR_SHORT = ['أحد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
/** 22 Nov 2026 is a Sunday. */
const dayName = (dow: number, style: 'short' | 'long') =>
  style === 'short' && getLang() === 'ar'
    ? AR_SHORT[dow]
    : new Date(Date.UTC(2026, 10, 22 + dow)).toLocaleDateString(locale(), { weekday: style, timeZone: 'UTC' });

/**
 * 5.0.2: the days of the week you go out (work, uni). The daily amount on Home divides what's left
 * by these days only. Every day is on by default. Saved to your account.
 */
export default function SpendDaysPicker() {
  const { user } = useApp();
  const qc = useQueryClient();
  const mask = user.spendDays ?? ALL_DAYS;
  const [pending, setPending] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const count = ORDER.filter((d) => (mask >> d) & 1).length;

  const toggle = async (dow: number) => {
    const next = mask ^ (1 << dow);
    setErr(null);
    setSaved(false);
    if (next === 0) {
      setErr(t('Pick at least one day.'));
      return;
    }
    setPending(dow);
    try {
      const r = await api<{ user: User }>('/settings', 'PUT', { spendDays: next });
      qc.setQueryData(['me'], r);
      setSaved(true);
    } catch (e) {
      setErr(tServer((e as Error).message));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="spend-days">
      <div className="spend-days-head">
        <span className="settings-row-label">{t('Days you go out')}</span>
        {saved && (
          <span className="saved-tick" role="status">
            <Check size={14} aria-hidden="true" /> {t('Days saved')}
          </span>
        )}
      </div>
      <div className="spend-days-row" role="group" aria-label={t('Days you go out')}>
        {ORDER.map((d) => {
          const on = ((mask >> d) & 1) === 1;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={dayName(d, 'long')}
              className={`spend-day${on ? ' on' : ''}${pending === d ? ' saving' : ''}`}
              disabled={pending !== null}
              onClick={() => toggle(d)}
            >
              {dayName(d, 'short')}
            </button>
          );
        })}
      </div>
      <p className="tiny mute">
        {count === 7
          ? t('Your daily amount is spread over every day. Turn off the days you stay home to get more on the days you go out.')
          : t('Your daily amount is spread over these {n} days a week. On other days Home shows a day off.', { n: count })}
      </p>
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}

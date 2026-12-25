import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { ALL_DAYS } from '../domain/calc';
import { getLang, locale, t, tServer } from '../i18n';
import { useApp, type User } from '../state';
import { GoalTank } from './GoalTank';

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
 * 5.0.2: your days off (no work or uni). The daily amount on Home divides what's left by the other days only.
 * 6.1.3: seven glasses, as on Expenses: full = a day you spend, empty = a day off.
 * Stored as `spendDays`, the days that are NOT off (127 = no days off). Saved to your account.
 */
export default function SpendDaysPicker() {
  const { user } = useApp();
  const qc = useQueryClient();
  const mask = user.spendDays ?? ALL_DAYS;
  const [pending, setPending] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const other = ORDER.filter((d) => (mask >> d) & 1).length;

  const toggle = async (dow: number) => {
    const next = mask ^ (1 << dow);
    setErr(null);
    setSaved(false);
    if (next === 0) {
      setErr(t("Keep at least one day that isn't a day off."));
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
        <span className="spend-days-title">{t('Your days off')}</span>
        {saved && (
          <span className="saved-tick" role="status">
            <Check size={14} aria-hidden="true" /> {t('Days saved')}
          </span>
        )}
      </div>
      <div className="glasses off-days" role="group" aria-label={t('Your days off')}>
        {ORDER.map((d) => {
          const off = ((mask >> d) & 1) === 0;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={off}
              aria-label={dayName(d, 'long')}
              className={`glass ${pending === d ? 'is-saving' : ''}`}
              disabled={pending !== null}
              onClick={() => toggle(d)}
            >
              <GoalTank progress={off ? 0 : 0.75} />
              <span>{dayName(d, 'short')}</span>
            </button>
          );
        })}
      </div>
      <p className="tiny mute">
        {other === 7
          ? t("Mark the days you don't go to work or uni. Your daily amount is then spread over the other days.")
          : t('Your daily amount is spread over the other {n} days a week.', { n: other })}{' '}
        {t('A full glass is a day you spend. An empty one is a day off.')}
      </p>
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}

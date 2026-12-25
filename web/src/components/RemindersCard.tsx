import { ShieldCheck } from 'lucide-react';
import { t } from '../i18n';
import { isNative } from '../native';
import { useReminderPrefs } from '../notify';
import { openPermissions } from '../pages/Permissions';
import { useApp } from '../state';
import { SetField, SetGroup, SetRow, SetSwitch } from './SettingRows';

/** Settings (Android app only): which notifications to get, and the permissions screen again. */
export default function RemindersCard() {
  const { user } = useApp();
  const [prefs, update] = useReminderPrefs(user.id);
  if (!isNative()) return null;
  const row = (id: string, label: string, checked: boolean, on: (v: boolean) => void) => <SetSwitch id={id} label={label} checked={checked} onChange={on} />;
  return (
    <SetGroup>
      <p className="set-note">{t('Notifications on this phone. Nothing is sent from the server.')}</p>
      {row('rem-budget', t('A category reaches 80% or 100% of its budget'), prefs.budget, (v) => void update({ budget: v }))}
      {row('rem-recurring', t('A recurring expense is due'), prefs.recurring, (v) => void update({ recurring: v }))}
      {row('rem-planned', t('On the day of a planned expense: how did it go?'), prefs.planned, (v) => void update({ planned: v }))}
      {row('rem-payday', t('On payday: put the monthly saving into your goals'), prefs.payday, (v) => void update({ payday: v }))}
      {row('rem-fortnight', t('Every 2 weeks: how much money is left'), prefs.fortnight, (v) => void update({ fortnight: v }))}
      {row('rem-forecast', t('At most once a week: when the forecast says you will run short'), prefs.forecast, (v) => void update({ forecast: v }))}
      {row('rem-month-end', t('Last evening of the month: a summary'), prefs.monthEnd, (v) => void update({ monthEnd: v }))}
      {row('rem-daily', t("Every day: log today's expenses"), prefs.daily, (v) => void update({ daily: v }))}
      {prefs.daily && (
        <SetField label={t('Time')}>
          <input id="rem-time" type="time" className="input" value={prefs.dailyTime} onChange={(e) => e.target.value && void update({ dailyTime: e.target.value })} />
        </SetField>
      )}
      <SetRow icon={ShieldCheck} label={t('App permissions')} onClick={openPermissions} />
    </SetGroup>
  );
}

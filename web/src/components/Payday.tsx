import { Coins, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { PaydayItem } from '../domain/calc';
import { fmtMoney } from '../domain/money';
import { t } from '../i18n';
import { isNative } from '../native';
import { syncPaydayNote } from '../notify';
import { readLock } from '../pin';
import { shortDate, todayIso, useApp } from '../state';
import { AccountPicker, defaultAccountId, useAccounts } from './AccountPicker';
import { useOverlay } from './Overlays';
import { Card, COLORS, SectionTitle, tint } from './ui';

/**
 * 6.1.2 "Save on payday": from the first day of the budget month, each goal with the switch on asks once whether to put
 * its monthly amount in. One tap saves it as a normal deposit; "Not this month" asks again next payday.
 */
export function PaydayDue() {
  const { data, fmt, refresh, user } = useApp();
  const { toast } = useOverlay();
  const accounts = useAccounts();
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const due = data?.paydayDue ?? [];
  if (!data || !due.length) return null;
  // The money has just landed where the income goes, so it is taken from there unless another account is picked.
  const landed = accounts.find((a) => a.id === data.budget.incomeAccountId)?.id;
  const account = picked ?? landed ?? defaultAccountId(user, accounts);

  const act = async (d: PaydayItem, save: boolean) => {
    setBusy(true);
    try {
      if (save) await api(`/goals/${d.goalId}/payday/save`, 'POST', { amount: d.amount, accountId: account });
      else await api(`/goals/${d.goalId}/payday/skip`, 'POST');
      toast(save ? t('{amount} saved for {name}.', { amount: fmt(d.amount), name: d.name }) : t('Okay. Masrofy asks again next payday.'));
    } catch (e) {
      toast((e as Error).message);
    }
    await refresh();
    setBusy(false);
  };

  return (
    <Card className="due-card">
      <SectionTitle>{t('Save on payday')}</SectionTitle>
      {due.map((d) => (
        <div key={d.goalId} className="due-row">
          <span className="avatar" style={{ color: COLORS.accent, background: tint(COLORS.accent, 14) }} aria-hidden="true">
            <Coins size={17} />
          </span>
          <span className="grow due-text">
            <span className="txn-title">{t('Put {amount} into {name}?', { amount: fmt(d.amount), name: d.name })}</span>
            <span className="tiny mute block">{d.date === todayIso() ? t('Payday is today') : t('Payday was {date}', { date: shortDate(d.date) })}</span>
          </span>
          <span className="due-actions">
            <button type="button" className="btn text small" disabled={busy} aria-label={t('Not this month: {name}', { name: d.name })} onClick={() => act(d, false)}>
              {t('Not this month')}
            </button>
            <button type="button" className="add-btn" disabled={busy} aria-label={t('Save {amount} for {name}', { amount: fmt(d.amount), name: d.name })} onClick={() => act(d, true)}>
              <Plus size={15} strokeWidth={2.6} />
              <span>{t('Put it in')}</span>
            </button>
          </span>
        </div>
      ))}
      {accounts.length > 1 && <AccountPicker value={account} onChange={setPicked} label={t('Take it from')} />}
    </Card>
  );
}

/** Android app: one notification at 09:00 on the next payday while a goal asks, in step with the goals. */
export function usePaydayNote() {
  const { data, user, startDay } = useApp();
  const goals = data?.goals;
  useEffect(() => {
    if (!goals || !isNative()) return;
    void syncPaydayNote(user.id, goals, startDay, { fmt: (m) => fmtMoney(m, user.currency), locked: !!readLock(user.id) });
  }, [goals, user.id, user.currency, startDay]);
}

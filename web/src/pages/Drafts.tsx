import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BellRing } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { DRAFTS_KEY, forgetAlerts, readCapture, useDrafts } from '../capture';
import { IncomeForm } from '../components/IncomeSheet';
import { Sheet, useOverlay } from '../components/Overlays';
import { Card, COLORS, IconButton, PageHeader } from '../components/ui';
import { localDateTime, maybeAdded, type Draft } from '../domain/drafts';
import { fmtMoney } from '../domain/money';
import { t } from '../i18n';
import { canCapturePayments } from '../native';
import { fmtTime, shortDate, useApp } from '../state';
import { ExpenseForm } from './Expenses';

/**
 * 5.0.0 "Payments found": what the phone picked up from the bank and wallet alerts the user chose. Nothing is saved
 * on its own (owner's choice "Always ask"): Add opens the usual form filled in, Dismiss lets the phone forget it.
 */
export default function Drafts() {
  const { user, data } = useApp();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { toast } = useOverlay();
  const capable = useQuery({ queryKey: ['can-capture'], queryFn: canCapturePayments, staleTime: Infinity });
  const enabled = readCapture(user.id).enabled;
  const q = useDrafts(user.id);
  const drafts = q.data?.drafts ?? [];
  const [open, setOpen] = useState<Draft | null>(null);

  // A guess at the category for each shop, from what this account did before (merchant rules, then history).
  const shops = drafts.filter((d) => d.direction === 'out').map((d) => d.merchant);
  const guess = useQuery({
    queryKey: ['categorize', shops],
    queryFn: () => api<{ categories: (number | null)[] }>('/categorize', 'POST', { items: shops }),
    enabled: shops.some(Boolean),
    staleTime: 5 * 60_000,
  });
  const categoryFor = (d: Draft) => {
    const i = drafts.filter((x) => x.direction === 'out').indexOf(d);
    return i >= 0 ? (guess.data?.categories[i] ?? null) : null;
  };

  const done = async (d: Draft) => {
    await forgetAlerts(d.ids);
    await qc.invalidateQueries({ queryKey: DRAFTS_KEY });
  };
  const dismiss = async (d: Draft) => {
    await done(d);
    toast(t('Dismissed.'));
  };

  const money = (d: Draft) => fmtMoney(d.amount, d.currency || user.currency);
  const logged = (data?.expenses ?? []).map((e) => ({ date: e.date, amount: e.amount }));

  return (
    <div className="page drafts-page">
      <PageHeader title={t('Payments found')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/')} flip />} />

      {capable.data === false ? (
        <Card className="stack">
          <p className="small mute">{t('Payments found in your bank and wallet alerts show up here. This needs the Masrofy Android app, version 5.0.0 or newer.')}</p>
        </Card>
      ) : !enabled ? (
        <Card className="stack">
          <p className="small mute">{t('Masrofy can spot payments in the alerts from your bank and wallet apps, and ask you before adding each one.')}</p>
          <button type="button" className="btn primary block" onClick={() => nav('/settings/alerts')}>
            <BellRing size={18} aria-hidden="true" /> {t('Set up payment alerts')}
          </button>
        </Card>
      ) : drafts.length === 0 ? (
        <Card className="stack">
          <p className="small mute">{q.isLoading ? t('Loading') : t('Nothing waiting. New payments from your bank and wallet alerts show up here.')}</p>
        </Card>
      ) : (
        <div className="list drafts-list">
          {drafts.map((d) => {
            const when = localDateTime(d.time);
            const dup = d.direction === 'out' && maybeAdded(d, logged);
            return (
              <div key={d.key} className="list-item draft-row">
                <div className="draft-top">
                  <span className="grow">
                    <span className="txn-title">{d.merchant || (d.direction === 'in' ? t('Money in') : t('Payment'))}</span>
                    <span className="tiny mute block">
                      {shortDate(when.date)} · {fmtTime(when.time)} · {d.sources.join(' · ')}
                    </span>
                    {dup && <span className="tiny draft-dup block">{t('Maybe already added')}</span>}
                  </span>
                  <span className="txn-amount" dir="ltr" style={{ color: d.direction === 'in' ? COLORS.accent : COLORS.text }}>
                    {d.direction === 'in' ? '+' : '−'}
                    {money(d)}
                  </span>
                </div>
                <div className="draft-actions">
                  <button type="button" className="btn ghost small" onClick={() => void dismiss(d)}>
                    {t('Dismiss')}
                  </button>
                  <button type="button" className="btn primary small" onClick={() => setOpen(d)}>
                    {t('Add')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {enabled && (
        <button type="button" className="btn text block" onClick={() => nav('/settings/alerts')}>
          {t('Payment alerts settings')}
        </button>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.direction === 'in' ? t('Add extra income') : t('Add expense')}>
        {open &&
          (open.direction === 'in' ? (
            <IncomeForm
              key={open.key}
              draft={{ amount: open.amount, description: open.merchant, date: localDateTime(open.time).date, accountId: open.accountId }}
              onSaved={() => void done(open)}
              onDone={() => setOpen(null)}
            />
          ) : (
            <ExpenseForm
              key={open.key}
              draft={{
                amount: open.amount,
                description: open.merchant,
                ...localDateTime(open.time),
                categoryId: categoryFor(open),
                accountId: open.accountId,
                clientId: open.key,
              }}
              onSaved={() => void done(open)}
              onDone={() => setOpen(null)}
            />
          ))}
      </Sheet>
    </div>
  );
}

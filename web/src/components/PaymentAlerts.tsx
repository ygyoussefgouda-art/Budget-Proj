import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareText, Smartphone, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { DRAFTS_KEY, readCapture, saveCapture, type CaptureConfig } from '../capture';
import type { CaptureSource } from '../domain/drafts';
import { t } from '../i18n';
import { BudgetNative, canCapturePayments } from '../native';
import { useApp } from '../state';
import { useAccounts } from './AccountPicker';
import { useOverlay } from './Overlays';
import { Card, Field, SectionTitle } from './ui';

/**
 * 5.0.0 Settings → Payment alerts (Android app). The user turns it on, gives notification access and/or SMS
 * permission, and picks exactly which apps and SMS senders count. Everything else is ignored before it is kept.
 */
export function PaymentAlertsSettings() {
  const { user } = useApp();
  const qc = useQueryClient();
  const { confirm, toast } = useOverlay();
  const accounts = useAccounts();
  const [cfg, setCfg] = useState<CaptureConfig>(() => readCapture(user.id));
  const [sender, setSender] = useState('');
  const [picking, setPicking] = useState(false);
  const capable = useQuery({ queryKey: ['can-capture'], queryFn: canCapturePayments, staleTime: Infinity });
  // Checked again when the user comes back from Android's settings.
  const status = useQuery({
    queryKey: ['capture-status'],
    queryFn: () => BudgetNative.captureStatus(),
    enabled: !!capable.data,
    refetchOnWindowFocus: true,
  });
  const recent = useQuery({
    queryKey: ['capture-recent-apps'],
    queryFn: () => BudgetNative.recentApps(),
    enabled: picking && !!status.data?.notificationAccess,
  });

  const update = (next: CaptureConfig) => {
    setCfg(next);
    void saveCapture(user.id, next).then(() => qc.invalidateQueries({ queryKey: DRAFTS_KEY }));
  };
  const addSource = (s: Omit<CaptureSource, 'id' | 'enabled' | 'accountId'>) => {
    if (cfg.sources.some((x) => x.kind === s.kind && x.match.toLowerCase() === s.match.toLowerCase())) return;
    update({ ...cfg, sources: [...cfg.sources, { ...s, id: `${s.kind}:${s.match}`, enabled: true, accountId: null }] });
  };
  const setSource = (id: string, patch: Partial<CaptureSource>) =>
    update({ ...cfg, sources: cfg.sources.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const removeSource = (id: string) => update({ ...cfg, sources: cfg.sources.filter((s) => s.id !== id) });

  const requestSms = async () => {
    const r = await BudgetNative.requestSms().catch(() => ({ sms: 'denied' as const }));
    // Android stops asking after a second "Don't allow": the app's own settings page is the only way then.
    if (r.sms !== 'granted' && status.data?.sms === 'denied') await BudgetNative.openAppSettings().catch(() => undefined);
    await status.refetch();
  };
  const deleteAll = async () => {
    if (!(await confirm(t('Delete all found payments?'), t('The payments waiting on this phone are removed. Expenses you already added stay.'), t('Delete')))) return;
    await BudgetNative.clearCaptures().catch(() => undefined);
    await qc.invalidateQueries({ queryKey: DRAFTS_KEY });
    toast(t('Found payments deleted.'));
  };

  if (capable.isLoading) return null;
  if (!capable.data)
    return (
      <Card>
        <p className="small mute">{t('Update the Masrofy app to version 5.0.0 or newer to use payment alerts.')}</p>
      </Card>
    );

  const s = status.data;
  const apps = cfg.sources.filter((x) => x.kind === 'app');
  return (
    <>
      <Card>
        <label className="setting-switch">
          <span className="grow">
            <span className="setting-switch-label">{t('Spot payments in alerts')}</span>
            <span className="tiny mute block">
              {t('Masrofy reads alerts only from the apps and SMS senders you pick, keeps them on this phone, and asks you before adding anything.')}
            </span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={cfg.enabled} onChange={(e) => update({ ...cfg, enabled: e.target.checked })} />
        </label>
      </Card>

      {cfg.enabled && (
        <>
          <Card>
            <SectionTitle>{t('Permissions')}</SectionTitle>
            <div className="perm-line">
              <Smartphone size={18} className="mute" aria-hidden="true" />
              <span className="grow small">{t('Notifications from your bank and wallet apps')}</span>
              {s?.notificationAccess ? (
                <span className="tiny mute">{t('Allowed')}</span>
              ) : (
                <button type="button" className="btn tonal small" onClick={() => void BudgetNative.openNotificationAccess()}>
                  {t('Allow')}
                </button>
              )}
            </div>
            <div className="perm-line">
              <MessageSquareText size={18} className="mute" aria-hidden="true" />
              <span className="grow small">{t('New bank SMS (never your old messages)')}</span>
              {s?.sms === 'granted' ? (
                <span className="tiny mute">{t('Allowed')}</span>
              ) : (
                <button type="button" className="btn tonal small" onClick={() => void requestSms()}>
                  {t('Allow')}
                </button>
              )}
            </div>
            <p className="tiny mute">{t('You need at least one. Notification access shows Android’s own settings page: find Masrofy there and turn it on.')}</p>
          </Card>

          <Card>
            <SectionTitle>{t('Where payments come from')}</SectionTitle>
            {cfg.sources.length === 0 && <p className="small mute">{t('Nothing picked yet. Add your bank’s SMS sender or your wallet app.')}</p>}
            <div className="list capture-sources">
              {cfg.sources.map((x) => (
                <div key={x.id} className="list-item capture-source">
                  <span className="grow">
                    <span className="txn-title">{x.label}</span>
                    <span className="tiny mute block" dir="auto">
                      {x.kind === 'app' ? t('App notifications') : t('SMS from {sender}', { sender: x.match })}
                    </span>
                    {accounts.length > 1 && (
                      <select
                        className="input capture-account"
                        aria-label={t('Account for its payments')}
                        value={x.accountId ?? ''}
                        onChange={(e) => setSource(x.id, { accountId: e.target.value ? Number(e.target.value) : null })}
                      >
                        <option value="">{t('Usual account')}</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </span>
                  <button type="button" className="icon-btn" aria-label={t('Remove {name}', { name: x.label })} onClick={() => removeSource(x.id)}>
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <form
              className="capture-add"
              onSubmit={(e) => {
                e.preventDefault();
                const v = sender.trim();
                if (!v) return;
                addSource({ kind: 'sms', match: v, label: v });
                setSender('');
              }}
            >
              <Field label={t('SMS sender')} hint={t('The name or number your bank’s messages come from, as it shows in your messages app.')}>
                <div className="capture-add-row">
                  <input className="input grow" dir="auto" value={sender} maxLength={40} onChange={(e) => setSender(e.target.value)} />
                  <button type="submit" className="btn tonal" disabled={!sender.trim()}>
                    {t('Add')}
                  </button>
                </div>
              </Field>
            </form>

            {s?.notificationAccess && (
              <>
                <button type="button" className="btn tonal block" onClick={() => setPicking((v) => !v)}>
                  {t('Add an app')}
                </button>
                {picking && (
                  <div className="capture-apps">
                    {(recent.data?.apps ?? []).filter((a) => !apps.some((x) => x.match === a.package)).length === 0 ? (
                      <p className="tiny mute">{t('Apps that sent you a notification in the last day show here. Make a payment or open the app’s notifications, then look again.')}</p>
                    ) : (
                      (recent.data?.apps ?? [])
                        .filter((a) => !apps.some((x) => x.match === a.package))
                        .map((a) => (
                          <button
                            key={a.package}
                            type="button"
                            className="chip"
                            onClick={() => {
                              addSource({ kind: 'app', match: a.package, label: a.label });
                              setPicking(false);
                            }}
                          >
                            {a.label}
                          </button>
                        ))
                    )}
                  </div>
                )}
              </>
            )}
          </Card>

          <Card>
            <button type="button" className="btn outline danger-text block" onClick={() => void deleteAll()}>
              <Trash2 size={18} aria-hidden="true" /> {t('Delete all found payments')}
            </button>
            <p className="tiny mute">{t('Alerts stay on this phone for 30 days at most and are never sent to the server or put in backups.')}</p>
          </Card>
        </>
      )}
    </>
  );
}

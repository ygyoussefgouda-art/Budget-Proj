import { useQuery, useQueryClient } from '@tanstack/react-query';
import { crossfade } from '../motion';
import { ArrowLeft, Bell, CalendarDays, Camera, Check, CircleHelp, Coins, Database, Download, FileSpreadsheet, FileUp, GraduationCap, KeyRound, Layers, LogOut, Mail, MonitorSmartphone, Shield, ShieldCheck, Trash2, Upload, UserX, Vibrate, WalletCards } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';

/** 3.6.0: the areas of Settings, each its own page (/settings/<area>). 6.1.3: the look has no page, it is on the first screen. */
type SettingsArea = 'account' | 'month' | 'reminders' | 'data' | 'help';
import { api } from '../api';
import { ExportCardBody } from '../components/ExportLinks';
import MonthStartPicker from '../components/MonthStartPicker';
import SpendDaysPicker from '../components/SpendDaysPicker';
import { Avatar } from '../components/Avatar';
import { GoalTank } from '../components/GoalTank';
import { SetField, SetGroup, SetRow, SetSwitch } from '../components/SettingRows';
import { ProfilePhoto } from '../components/ProfilePhoto';
import { Sheet, useOverlay } from '../components/Overlays';
import { newPasswordError, PasswordRules } from '../components/PasswordRules';
import { restartTutorial } from '../components/Tutorial';
import { Field, FormError, IconButton, PageHeader, SaveButton, Segmented } from '../components/ui';
import { langOptions, t, useI18n, type LangPref } from '../i18n';
import { clearKit, clearQueue } from '../offline';
import { haptic, hapticsOn, isNative, saveFile, setHapticsOn } from '../native';
import { readLock, removeLock } from '../pin';
import AppLockSettings from '../components/AppLockSettings';
import { GetAndroidAppCard, UpdateCard } from '../components/AndroidApp';
import RemindersCard from '../components/RemindersCard';
import QuickAddCard from '../components/QuickAddCard';
import TwoFactorCard from '../components/TwoFactorCard';
import ContactCard from '../components/ContactCard';
import { CURRENCIES, ordinal, periodLabel, thisMonth, useApp } from '../state';
import { applyLook, getThemePref, isAppTheme, setThemePref, THEME_INFO, THEMES, type AppTheme, type ThemePref } from '../theme';
import { APP_NAME, APP_VERSION, DEVELOPER, MARK, VERSION_KEY } from '../version';

export default function Settings() {
  const { user, refresh, startDay } = useApp();
  const { pref: langPref, setPref: setLangPref } = useI18n();
  const [themePref, setThemePrefState] = useState<ThemePref>(getThemePref);
  const { confirm, confirmPassword, toast } = useOverlay();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { section } = useParams<{ section?: string }>();
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<'password' | 'email' | 'delete' | 'month' | 'photo' | 'export' | null>(null);
  const [locked, setLocked] = useState(() => !!readLock(user.id));

  /** Saves one setting; false when it failed (the message is shown). */
  const saveSetting = async (change: { currency?: string; rollover?: boolean; mergeRepeats?: boolean; theme?: AppTheme }) => {
    try {
      const r = await api<{ user: typeof user }>('/settings', 'PUT', change);
      qc.setQueryData(['me'], r);
      if (change.rollover !== undefined) await refresh(); // the budget amounts change
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };
  const setCurrency = (currency: string) => saveSetting({ currency });
  /** The theme shows at once; if saving fails it goes back to the account's theme. */
  const look: AppTheme = isAppTheme(user.theme) ? user.theme : 'racing-green';
  const pickLook = async (v: AppTheme) => {
    if (v === look) return;
    crossfade(() => applyLook(v)); // 4.1.2: the new theme fades in
    if (!(await saveSetting({ theme: v }))) applyLook(look);
  };

  const exportBackup = async () => {
    try {
      const data = await api('/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      // Browser: a download. Android app: the share sheet (save to Files, Drive...).
      await saveFile(blob, `budget-me-backup-${new Date().toISOString().slice(0, 10)}.json`);
    } catch (e) {
      toast(t('Export failed: {error}', { error: (e as Error).message }));
    }
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        toast(t('This file is not a valid backup.'));
        return;
      }
      const password = await confirmPassword(
        t('Restore backup?'),
        t('This replaces ALL current data with the backup, and removes all receipt photos. This cannot be undone.'),
        t('Restore'),
        { label: t('Download backup first'), icon: <Download size={18} />, run: exportBackup },
      );
      if (password === null) return;
      await api('/backup/restore', 'POST', { password, backup: json });
      await refresh();
      toast(t('Backup restored.'));
    } catch (e) {
      // Nothing was changed when a restore fails (it runs in one transaction): say so, then why.
      toast(t('Nothing was restored: {error}', { error: (e as Error).message }));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const erase = async () => {
    const password = await confirmPassword(
      t('Erase everything?'),
      t('All expenses, receipts, loans, savings and budgets are deleted. Export a backup first if unsure.'),
      t('Erase'),
      { label: t('Download backup first'), icon: <Download size={18} />, run: exportBackup },
    );
    if (password === null) return;
    try {
      await api('/reset', 'POST', { password });
      await refresh();
      toast(t('All data erased.'));
    } catch (e) {
      toast((e as Error).message);
    }
  };

  /** Back to the sign-in screen and forget all cached data. */
  const signedOut = async () => {
    removeLock(user.id); // the app lock: signing in again starts without one
    // Update the observed ['me'] query first (shows the login screen), then drop cached data.
    qc.setQueryData(['me'], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    // Then the offline kit and the saved copy leave the phone (after the cache is already signed out,
    // so a late save can't write the old account back).
    await clearKit();
  };
  const logout = async () => {
    await api('/auth/logout', 'POST').catch(() => undefined);
    await signedOut();
  };
  const logoutAll = async () => {
    if (!(await confirm(t('Sign out everywhere?'), t('Every phone and computer signed in to this account will be signed out, this one too.'), t('Sign out')))) return;
    await api('/auth/logout-all', 'POST').catch(() => undefined);
    await signedOut();
  };

  const range = periodLabel(thisMonth(startDay), startDay);

  // What stands between a stranger and this account; the third is on this phone only.
  const guards = [!!user.email, !!user.twoFactor, locked];
  const guardsOn = guards.filter(Boolean).length;

  /**
   * 3.6.0 (owner: "declutter the settings tab, it has way too much"): who you are plus a short menu of areas, each its own page.
   * 6.1.3 (owner: match the new look; picked "everyday things first" of three): the theme, dark or light and the language
   * are right here, the rest are plain rows below. An area with nothing in it (Reminders in a browser) is left out.
   */
  const areas: { key: SettingsArea; icon: typeof Shield; label: string; sub: string }[] = [
    { key: 'account', icon: Shield, label: t('Account and security'), sub: t('{n} of {total} protections on', { n: guardsOn, total: guards.length }) },
    { key: 'month', icon: CalendarDays, label: t('Your month'), sub: t('Payday on the {day}', { day: ordinal(startDay) }) },
    ...(isNative() ? [{ key: 'reminders' as const, icon: Bell, label: t('Reminders'), sub: t('What this phone tells you about') }] : []),
    { key: 'data', icon: Database, label: t('Your data'), sub: t('Import, export and backup') },
    { key: 'help', icon: CircleHelp, label: t('Help and about'), sub: t('Updates, contact us, tutorial') },
  ];
  const area = areas.find((a) => a.key === section);
  if (section && !area) return <Navigate to="/settings" replace />;

  return (
    <div className="page settings-page">
      <PageHeader
        title={area ? area.label : t('Settings')}
        left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav(area ? '/settings' : '/')} flip />}
      />

      {!area && (
        <>
          {/* 2.6.0 (critique): who you are opens the page; the email is changed right here */}
          <section className="identity" aria-label={t('Account')}>
            {/* 3.11: tap your circle to add, change or remove your profile picture */}
            <button
              type="button"
              className="identity-photo-btn"
              aria-label={user.avatarUrl ? t('Change profile picture') : t('Add a profile picture')}
              onClick={() => setSheet('photo')}
            >
              <Avatar name={user.username} url={user.avatarUrl} className="identity-avatar" />
              <span className="identity-photo-badge" aria-hidden="true">
                <Camera size={13} />
              </span>
            </button>
            <span className="identity-text">
              <strong className="identity-name" dir="ltr">
                {user.username}
              </strong>
              {user.email ? (
                <span className="identity-email" dir="ltr">
                  {user.email}
                </span>
              ) : (
                <span className="identity-email">{t('No email yet: add one so you can reset your password yourself.')}</span>
              )}
            </span>
            <button type="button" className="btn tonal small identity-btn" onClick={() => setSheet('email')}>
              <Mail size={16} aria-hidden="true" /> {user.email ? t('Change email') : t('Add email')}
            </button>
          </section>

          {/* Each theme is a jar of its own water (`look-*` in styles.css); the chosen one fills up */}
          <SetGroup title={t('Theme')}>
            <div className="theme-jars" role="group" aria-label={t('Theme')}>
              {THEMES.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`theme-jar look-${v}`}
                  style={{ '--band': THEME_INFO[v].band } as CSSProperties}
                  aria-pressed={look === v}
                  onClick={() => void pickLook(v)}
                >
                  <span className="theme-jar-glass">
                    <GoalTank progress={look === v ? 0.78 : 0.5} />
                    {look === v && (
                      <span className="theme-jar-on" aria-hidden="true">
                        <Check size={14} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  <span className="theme-jar-name">{t(THEME_INFO[v].label)}</span>
                </button>
              ))}
            </div>
          </SetGroup>
          <section className="set-look">
            <h2 className="sr-only">{t('Appearance')}</h2>
            <Segmented
              value={themePref}
              onChange={(v) =>
                crossfade(() => {
                  setThemePrefState(v);
                  setThemePref(v);
                })
              }
              options={[
                { value: 'dark', label: t('Dark') },
                { value: 'light', label: t('Light') },
                { value: 'system', label: t('System') },
              ]}
            />
          </section>
          <section className="set-look">
            <h2 className="sr-only">{t('Language')}</h2>
            <Segmented value={langPref} onChange={(v: LangPref) => setLangPref(v)} options={langOptions()} />
          </section>
          <p className="set-note">{t('The theme follows your account. Dark or light and the language stay on this device; System means the same as your phone.')}</p>

          <nav className="settings-menu" aria-label={t('Settings')}>
            {areas.map(({ key, icon, label, sub }) => (
              <SetRow key={key} icon={icon} label={label} sub={sub} to={`/settings/${key}`} />
            ))}
            {/* 2.7.0: haptics are Android-app only and on by default (owner); saved on this phone */}
            {isNative() && <VibrationSwitch />}
          </nav>
        </>
      )}

      {section === 'account' && (
        <>
          <div className="page-sum">
            <div className="page-sum-label">{t('What protects your account')}</div>
            <div className="hero-value">{t('{n} of {total} on', { n: guardsOn, total: guards.length })}</div>
            <GoalTank className="is-wide" progress={guardsOn / guards.length} />
          </div>
          <SetGroup>
            <SetRow
              icon={Mail}
              label={t('Email for a forgotten password')}
              sub={user.email || t('None yet, so only the person who runs the app can reset your password.')}
              subLtr={!!user.email}
              value={user.email ? t('Change') : t('Add')}
              onClick={() => setSheet('email')}
            />
            <TwoFactorCard />
            <AppLockSettings onChange={setLocked} />
          </SetGroup>
          <SetGroup title={t('Signing in')}>
            <SetRow icon={KeyRound} label={t('Change password')} onClick={() => setSheet('password')} />
            <SetRow icon={LogOut} flip label={t('Sign out')} opens={false} onClick={() => void logout()} />
            <SetRow icon={MonitorSmartphone} label={t('Sign out everywhere')} opens={false} onClick={() => void logoutAll()} />
          </SetGroup>
          {/* Last in this area (2.6.0 critique): nothing everyday sits below it. Both can't be undone, so each says
              what it removes, offers the backup first, and asks for the password. */}
          <SetGroup title={t('Danger zone')}>
            <SetRow danger icon={Trash2} label={t('Erase all data')} sub={t('Keeps your account and settings. Removes every expense, budget, saving and loan.')} onClick={() => void erase()} />
            <SetRow danger icon={UserX} label={t('Delete my account')} sub={t('Removes your account and everything in it, then signs you out.')} onClick={() => setSheet('delete')} />
          </SetGroup>
        </>
      )}

      {section === 'month' && (
        <>
          {/* 2.6.0 (critique): changed about once a year, so the day itself opens the calendar */}
          <button type="button" className="page-sum month-day" onClick={() => setSheet('month')}>
            <span className="page-sum-label">{t('I get my money on day')}</span>{' '}
            <span className="month-day-row">
              <strong className="hero-value">{ordinal(startDay)}</strong>{' '}
              <span className="set-value">{t('Change')}</span>
            </span>{' '}
            <span className="page-sum-note">
              {startDay === 1 ? t('Months run from the 1st to the last day of the month.') : t('Each month starts on the {day}. Right now that is {range}.', { day: ordinal(startDay), range })}
            </span>
          </button>
          <SpendDaysPicker />
          <SetGroup>
            <SettingSwitch
              icon={WalletCards}
              value={!!user.rollover}
              save={(v) => saveSetting({ rollover: v })}
              label={t('Carry over unspent budget')}
              hint={t('What a category does not spend is added to its budget next month. Going over does not lower next month.')}
            />
            <SettingSwitch
              icon={Layers}
              value={!!user.mergeRepeats}
              save={(v) => saveSetting({ mergeRepeats: v })}
              label={t('Add quick repeats together')}
              hint={t('The same expense (category, date and description) added again within 5 minutes goes into the last one: Transport 10 + Transport 10 = Transport 20.')}
            />
            <SetField icon={Coins} label={t('Displayed currency')} sub={t('Only the label changes. Amounts are not converted.')}>
              <select className="input" value={user.currency} onChange={(e) => void setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </SetField>
          </SetGroup>
        </>
      )}

      {section === 'reminders' && (
        <>
          <RemindersCard />
          <QuickAddCard />
        </>
      )}

      {section === 'data' && (
        <>
          <SetGroup title={t('Your expenses')}>
            <SetRow icon={FileUp} label={t('Import a bank statement')} sub={t('A CSV or Excel file. You check every row first, and nothing is added twice.')} to="/import" />
            <SetRow icon={FileSpreadsheet} label={t('Export to a spreadsheet')} sub={t('Expenses, loans or savings, for the dates you pick.')} onClick={() => setSheet('export')} />
          </SetGroup>
          <SetGroup title={t('Backup & restore')}>
            <SetRow icon={Download} label={t('Download backup')} sub={t('Your own copy of everything except receipt photos, which stay on the server.')} opens={false} onClick={() => void exportBackup()} />
            <SetRow icon={Upload} label={t('Restore from backup')} sub={t('Replaces what is here now. Asks for your password first.')} onClick={() => fileRef.current?.click()} />
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />
          </SetGroup>
        </>
      )}

      {section === 'help' && (
        <>
          <UpdateCard />
          <GetAndroidAppCard />
          <ContactCard />
          <SetGroup title={t('About')} trailing={<span className="stage-badge">{MARK}</span>}>
            <SetRow icon={GraduationCap} label={t('Show the tutorial again')} onClick={() => restartTutorial()} />
            {user.isAdmin && <SetRow icon={ShieldCheck} label={t('Open the admin page')} sub={t('Manage accounts, sign-ups and password resets.')} onClick={() => nav('/admin')} />}
          </SetGroup>
        </>
      )}

      <Sheet open={sheet === 'month'} onClose={() => setSheet(null)} title={t('Month start')}>
        {sheet === 'month' && <MonthStartPicker />}
      </Sheet>
      <Sheet open={sheet === 'export'} onClose={() => setSheet(null)} title={t('Export to a spreadsheet')}>
        {sheet === 'export' && <ExportCardBody />}
      </Sheet>
      <Sheet open={sheet === 'password'} onClose={() => setSheet(null)} title={t('Change password')}>
        {sheet === 'password' && (
          <ChangePasswordForm
            onDone={() => {
              setSheet(null);
              toast(t('Password changed. Other devices were signed out.'));
            }}
          />
        )}
      </Sheet>
      <Sheet open={sheet === 'email'} onClose={() => setSheet(null)} title={user.email ? t('Change email') : t('Add email')}>
        {sheet === 'email' && (
          <EmailForm
            current={user.email ?? ''}
            onDone={(r) => {
              qc.setQueryData(['me'], r);
              setSheet(null);
              toast(t('Email saved.'));
            }}
          />
        )}
      </Sheet>
      <Sheet open={sheet === 'photo'} onClose={() => setSheet(null)} title={t('Profile picture')}>
        {sheet === 'photo' && <ProfilePhoto user={user} onDone={() => setSheet(null)} />}
      </Sheet>
      <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)} title={t('Delete my account')}>
        {sheet === 'delete' && <DeleteAccountForm onDeleted={signedOut} downloadBackup={exportBackup} />}
      </Sheet>

      {(!area || area.key === 'help') && (
        <footer className="app-footer">
          <p>{t('Developed by {name}', { name: DEVELOPER })}</p>
          <p className="mute">
            {t(APP_NAME)} {t(VERSION_KEY, { mark: MARK, v: APP_VERSION })}
          </p>
        </footer>
      )}
    </div>
  );
}

/** Add or change the account email (for "Forgot password?" codes). Needs the password. */
function EmailForm({ current, onDone }: { current: string; onDone: (r: { user: unknown }) => void }) {
  const [email, setEmail] = useState(current);
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const mail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return setErr(t('That email address does not look right.'));
    if (!password) return setErr(t('Enter your password.'));
    setBusy(true);
    try {
      onDone(await api<{ user: unknown }>('/auth/email', 'PUT', { email: mail, password }));
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="form">
      <Field icon="mail" label={t('Email')} hint={t('Used only to send you a code if you forget your password.')}>
        <input className="input" dir="ltr" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
      </Field>
      <Field icon="key" label={t('Your password')}>
        <input className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <FormError text={err} />
      <SaveButton label={t('Save')} busy={busy} />
    </form>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const { user } = useApp();
  const strong = useQuery({ queryKey: ['auth-config'], queryFn: () => api<{ strongPasswords?: boolean }>('/auth/config'), staleTime: Infinity }).data?.strongPasswords ?? true;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!current) return setErr(t('Enter your current password.'));
    const pwErr = newPasswordError(next, user.username, strong);
    if (pwErr) return setErr(pwErr);
    if (next !== repeat) return setErr(t('The two passwords do not match.'));
    setBusy(true);
    try {
      await api('/auth/password', 'POST', { current, next });
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      <Field icon="key" label={t('Current password')}>
        <input className="input" dir="ltr" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field icon="lock" label={t('New password')} hint={strong ? undefined : t('At least 10 characters.')}>
        <input className="input" dir="ltr" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="change-pw-rules" />
      </Field>
      {strong && <PasswordRules password={next} id="change-pw-rules" />}
      <Field icon="lock" label={t('Repeat new password')}>
        <input className="input" dir="ltr" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      </Field>
      <p className="tiny mute">{t('Other phones and computers signed in to this account will be signed out.')}</p>
      <FormError text={err} />
      <SaveButton label={t('Change password')} busy={busy} />
    </form>
  );
}

function DeleteAccountForm({ onDeleted, downloadBackup }: { onDeleted: () => void; downloadBackup: () => Promise<void> }) {
  const { user } = useApp();
  const { confirm } = useOverlay();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setErr(t('Enter your password.'));
    const ok = await confirm(
      t('Delete "{name}" for good?', { name: user.username }),
      t('Your account and everything in it (expenses, receipts, savings, loans, budgets) are deleted. This cannot be undone.'),
      t('Delete'),
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api('/auth/delete-account', 'POST', { password });
      await clearQueue(user.id).catch(() => undefined); // expenses waiting offline go too
      onDeleted();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form">
      <p className="small">{t('Download a backup first if you might want your data later.')}</p>
      <button type="button" className="btn tonal block" onClick={() => void downloadBackup()}>
        <Download size={18} /> {t('Download backup first')}
      </button>
      <Field icon="key" label={t('Your password')}>
        <input className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <FormError text={err} />
      <button type="submit" className="btn danger block" disabled={busy}>
        {busy ? t('Deleting…') : t('Delete my account')}
      </button>
    </form>
  );
}

/** An account setting as a sliding switch: flips at once, and flips back if saving fails. */
function SettingSwitch({ icon, value, save, label, hint }: { icon: typeof Shield; value: boolean; save: (v: boolean) => Promise<boolean>; label: string; hint: string }) {
  const [on, setOn] = useState(value);
  useEffect(() => setOn(value), [value]);
  return (
    <SetSwitch
      icon={icon}
      label={label}
      sub={hint}
      checked={on}
      onChange={async (v) => {
        setOn(v);
        if (!(await save(v))) setOn(!v);
      }}
    />
  );
}

function VibrationSwitch() {
  const [on, setOn] = useState(hapticsOn);
  return (
    <SetSwitch
      icon={Vibrate}
      label={t('Vibration')}
      sub={t('A light tap when something is saved, and a pattern when you reach a goal or go over a budget. Saved on this phone.')}
      checked={on}
      onChange={(v) => {
        setHapticsOn(v);
        setOn(v);
        if (v) haptic();
      }}
    />
  );
}

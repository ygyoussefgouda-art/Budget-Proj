import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Copy, KeyRound, Lock, Shield, ShieldOff, UserPlus, UserX } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Avatar } from '../components/Avatar';
import { Bars } from '../components/charts';
import { GoalTank } from '../components/GoalTank';
import { Sheet, useOverlay } from '../components/Overlays';
import { SetGroup, SetRow, SetSwitch } from '../components/SettingRows';
import { COLORS, Empty, Field, FormError, IconButton, PageHeader, SaveButton } from '../components/ui';
import { locale, t } from '../i18n';
import { useApp } from '../state';

interface AdminUser { id: number; username: string; createdAt: string; lastActiveAt: string | null; receiptBytes: number; items: number; isAdmin: boolean; twoFactor?: boolean }
interface AuditEntry { id: number; actor: string; action: string; target: string | null; details: Record<string, unknown>; at: string }
interface ResetCode { code: string; username: string; expiresAt: string }

const when = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
const size = (bytes: number) =>
  bytes < 1024 * 1024 ? t('{n} KB', { n: Math.round(bytes / 1024) }) : t('{n} MB', { n: (bytes / (1024 * 1024)).toFixed(1) });


/** What an audit entry means, in words. */
function auditText(e: AuditEntry) {
  switch (e.action) {
    case 'user_deleted':
      return t('{actor} removed the account "{target}"', { actor: e.actor, target: e.target ?? '' });
    case 'reset_code_created':
      return t('{actor} made a password reset code for "{target}"', { actor: e.actor, target: e.target ?? '' });
    case 'password_reset':
      return t('"{target}" chose a new password with a reset code', { target: e.target ?? '' });
    case 'signup_settings_changed': {
      const open = e.details.allowSignup ? t('sign-ups open') : t('sign-ups closed');
      return t('{actor} changed sign-up settings: {what}', { actor: e.actor, what: open });
    }
    case 'reset_code_emailed':
      return t('"{target}" was emailed a password reset code', { target: e.target ?? '' });
    case 'admin_unlocked':
      return t('{actor} unlocked the admin area', { actor: e.actor });
    case 'admin_unlock_failed':
      return t('Wrong password or code for the admin area ({actor})', { actor: e.actor });
    case 'two_factor_on':
      return t('"{target}" turned on two-step sign-in', { target: e.target ?? '' });
    case 'two_factor_off':
      return t('"{target}" turned off two-step sign-in', { target: e.target ?? '' });
    case 'two_factor_reset':
      return t('{actor} turned off two-step sign-in for "{target}"', { actor: e.actor, target: e.target ?? '' });
    default:
      return `${e.actor}: ${e.action}`;
  }
}

interface AdminStatus { gated: boolean; twoFactor: boolean; unlockedUntil: string | null }
interface UsageStats {
  accounts: { total: number; twoFactor: number; new7: number; new30: number };
  active: { today: number; d7: number; d30: number };
  signupsByMonth: { month: string; count: number }[];
  dailyActive: { day: string; users: number; android: number; web: number }[];
  clients30d: { androidOnly: number; webOnly: number; both: number };
  trackedSince: string | null;
}

export default function Admin() {
  const { user } = useApp();
  const nav = useNavigate();
  // Only the admin account ever sees this page; for everyone else it doesn't exist (the server says 404 too).
  if (!user.isAdmin) return <Navigate to="/" replace />;
  return (
    <div className="page admin-page">
      <PageHeader title={t('Admin')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      <AdminGate />
    </div>
  );
}

/**
 * 2.3.0: the admin area opens only with two-step sign-in on, after the password and a current code, for
 * 15 minutes on this device. When the time is up it locks itself again.
 */
function AdminGate() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const status = useQuery({ queryKey: ['admin-status'], queryFn: () => api<AdminStatus>('/admin/status'), refetchInterval: 60_000 });
  const until = status.data?.unlockedUntil ? Date.parse(status.data.unlockedUntil) : 0;
  const open = !!status.data && (!status.data.gated || until > Date.now());
  // Lock the screen the moment the time is up.
  useEffect(() => {
    if (!until) return;
    const ms = until - Date.now();
    if (ms <= 0) return;
    const timer = setTimeout(() => void qc.invalidateQueries({ queryKey: ['admin-status'] }), ms + 500);
    return () => clearTimeout(timer);
  }, [until, qc]);
  // Leaving the admin area: nothing admin stays in memory.
  useEffect(() => () => qc.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('admin-') && q.queryKey[0] !== 'admin-status' }), [qc]);

  if (status.isLoading) return <p className="tiny mute">{t('Loading')}…</p>;
  if (status.isError) return <FormError text={(status.error as Error).message} />;
  const s = status.data!;
  if (s.gated && !s.twoFactor) {
    return (
      <div className="offline-note">
        <Shield size={20} aria-hidden="true" />
        <div>
          <p>{t('The admin area needs two-step sign-in. Turn it on in Settings, then come back.')}</p>
          <button type="button" className="link-btn" onClick={() => nav('/settings/account')}>
            {t('Open Settings')}
          </button>
        </div>
      </div>
    );
  }
  if (!open) return <UnlockForm />;
  return (
    <>
      {s.gated && (
        <div className="admin-lockbar">
          <Lock size={16} aria-hidden="true" />
          <span className="grow small">
            {t('Unlocked until {time}', { time: new Date(until).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit', hour12: true }) })}
          </span>
          <button
            type="button"
            className="btn text small"
            onClick={async () => {
              await api('/admin/lock', 'POST');
              qc.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('admin-') && q.queryKey[0] !== 'admin-status' });
              await qc.invalidateQueries({ queryKey: ['admin-status'] });
            }}
          >
            {t('Lock now')}
          </button>
        </div>
      )}
      <StatsCard />
      <SignupCard />
      <UsersCard />
      <AuditCard />
    </>
  );
}

function UnlockForm() {
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setErr(t('Enter your password.'));
    if (!/^\s*[\dA-Za-z-]{6,}\s*$/.test(code)) return setErr(t('Enter the 6-digit code from your app.'));
    setBusy(true);
    setErr(null);
    try {
      await api('/admin/unlock', 'POST', { password, code: code.trim() });
      setPassword('');
      setCode('');
      await qc.invalidateQueries({ queryKey: ['admin-status'] });
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <SetGroup title={t('Unlock the admin area')} className="admin-unlock">
      <form onSubmit={submit} className="form">
        <p className="set-note">{t('Type your password and the code from your authenticator app. It stays open for 15 minutes on this device.')}</p>
        <Field icon="key" label={t('Your password')}>
          <input className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field icon="lock" label={t('6-digit code')}>
          <input className="input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <FormError text={err} />
        <SaveButton label={t('Unlock')} busy={busy} />
      </form>
    </SetGroup>
  );
}

/** How many people use the app. Counts only: nobody's budget, names or entries. */
function StatsCard() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: () => api<UsageStats>('/admin/stats') });
  const n = (v: number) => v.toLocaleString(locale());
  if (q.isLoading) return <p className="tiny mute">{t('Loading')}…</p>;
  if (q.isError) return <FormError text={(q.error as Error).message} />;
  const s = q.data!;
  const days = s.dailyActive;
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(locale(), { month: 'short', timeZone: 'UTC' });
  const c = s.clients30d;
  const clientTotal = c.androidOnly + c.webOnly + c.both;
  const total = s.accounts.total;
  const active = [
    { label: t('Today'), count: s.active.today },
    { label: t('Last 7 days'), count: s.active.d7 },
    { label: t('Last 30 days'), count: s.active.d30 },
  ];
  const clients = [
    { label: t('Android app'), count: c.androidOnly },
    { label: t('Browser'), count: c.webOnly },
    { label: t('Both'), count: c.both },
  ];
  return (
    <>
      <section className="page-sum" aria-label={t('People using Masrofy')}>
        <div className="page-sum-label">{t('People using Masrofy')}</div>
        <div className="hero-value">{n(total)}</div>
        <p className="page-sum-note">
          {t('New: {a} this week, {b} this month.', { a: n(s.accounts.new7), b: n(s.accounts.new30) })}{' '}
          {s.accounts.twoFactor === 1 ? t('1 account uses two-step sign-in.') : t('{n} accounts use two-step sign-in.', { n: n(s.accounts.twoFactor) })}
        </p>
      </section>

      {/* 6.1.6: the glasses of Expenses; a full one would be every account */}
      <SetGroup title={t('How many opened it')}>
        <div className="glasses is-three">
          {active.map((a) => (
            <div key={a.label} className="glass">
              <span className="glass-n">{n(a.count)}</span>
              <GoalTank progress={total ? a.count / total : 0} />
              <span>{a.label}</span>
            </div>
          ))}
        </div>
        <p className="set-note">{t('A full glass would be every account.')}</p>
      </SetGroup>

      <SetGroup title={t('Active people per day')}>
        <Bars
          values={days.map((d) => d.users)}
          // A date every 7 days, ending on today (labels at the very edge would be cut off or overlap)
          labels={days.map((d, i) => ((days.length - 1 - i) % 7 === 0 && i > 0 ? dayLabel(d.day) : ''))}
          color={COLORS.accent}
          ariaLabel={t('Active people per day, last 30 days')}
        />
        <p className="set-note">
          {s.trackedSince
            ? t('Last 30 days. Daily numbers start on {date}.', { date: day(`${s.trackedSince}T00:00:00Z`) })
            : t('Daily numbers start from today.')}
        </p>
      </SetGroup>

      <SetGroup title={t('Android app or browser (last 30 days)')}>
        {clientTotal === 0 ? (
          <p className="set-note">{t('No numbers yet.')}</p>
        ) : (
          clients.map((x) => (
            <div key={x.label} className="admin-share">
              <span>{x.label}</span>
              <strong>{n(x.count)}</strong>
              <span className="thin-line" aria-hidden="true">
                <i style={{ width: `${(x.count / clientTotal) * 100}%` }} />
              </span>
            </div>
          ))
        )}
      </SetGroup>

      <SetGroup title={t('New accounts per month')}>
        <Bars
          values={s.signupsByMonth.map((m) => m.count)}
          // Every other month, ending on this one: twelve Arabic names run into each other on a small phone
          labels={s.signupsByMonth.map((m, i, all) => ((all.length - 1 - i) % 2 === 0 ? monthLabel(m.month) : ''))}
          color={COLORS.accent}
          ariaLabel={t('New accounts per month, last 12 months')}
        />
      </SetGroup>
    </>
  );
}

/** 6.1.6: a switch that saves at once, like the ones in Settings. */
function SignupCard() {
  const { toast } = useOverlay();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<{ allowSignup: boolean }>('/admin/settings') });
  const [busy, setBusy] = useState(false);

  const save = async (allowSignup: boolean) => {
    setBusy(true);
    try {
      qc.setQueryData(['admin-settings'], await api<{ allowSignup: boolean }>('/admin/settings', 'PUT', { allowSignup }));
      await qc.invalidateQueries({ queryKey: ['admin-audit'] });
      toast(t('Sign-up settings saved.'));
    } catch (x) {
      toast((x as Error).message);
    }
    setBusy(false);
  };

  return (
    <SetGroup title={t('Sign-ups')}>
      {/* No switch until the real setting is loaded: a guess could open sign-ups. */}
      {q.isLoading && <p className="tiny mute">{t('Loading')}…</p>}
      {q.isError && <FormError text={(q.error as Error).message} />}
      {q.data && (
        <SetSwitch
          icon={UserPlus}
          label={t('New people can sign up')}
          sub={q.data.allowSignup ? t('Anyone who can open the app can create an account.') : t('Nobody can create a new account. Existing accounts still sign in.')}
          checked={q.data.allowSignup}
          disabled={busy}
          onChange={(v) => void save(v)}
        />
      )}
    </SetGroup>
  );
}

/** 6.1.6: one row per person; tapping it opens what is known about the account and what can be done with it. */
function UsersCard() {
  const { user } = useApp();
  const { toast } = useOverlay();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-users'], queryFn: () => api<AdminUser[]>('/admin/users') });
  const [picked, setPicked] = useState<AdminUser | null>(null);
  const [step, setStep] = useState<'about' | 'code' | 'twoFactor' | 'remove'>('about');
  const [reset, setReset] = useState<ResetCode | null>(null);
  const open = (u: AdminUser) => {
    setPicked(u);
    setStep('about');
    setReset(null);
  };
  const close = () => {
    setPicked(null);
    setReset(null);
  };
  /** After an action: the sheet closes, the list and the log are read again. */
  const done = async (text: string) => {
    close();
    await qc.invalidateQueries({ queryKey: ['admin-users'] });
    await qc.invalidateQueries({ queryKey: ['admin-audit'] });
    toast(text);
  };

  const users = q.data ?? [];
  // Only the built-in owner may act on another admin; nobody resets the owner (its password is APP_PASSWORD).
  const canTouch = (u: AdminUser) => u.id !== user.id && (!u.isAdmin || user.username === 'owner');
  const lastActive = (u: AdminUser) => (u.lastActiveAt ? t('Last active {date}', { date: day(u.lastActiveAt) }) : t('Never active'));
  const titles = {
    about: picked?.username ?? '',
    code: t('Password reset code'),
    twoFactor: t('Turn off two-step sign-in'),
    remove: t('Remove an account'),
  };
  return (
    <SetGroup title={t('Users')} trailing={<span className="settled-count">{users.length.toLocaleString(locale())}</span>}>
      {q.isLoading && <p className="tiny mute">{t('Loading')}…</p>}
      {q.isError && <FormError text={(q.error as Error).message} />}
      {users.map((u) => (
        <button key={u.id} type="button" className="set-row admin-user" onClick={() => open(u)}>
          <Avatar name={u.username} />
          <span className="set-text">
            <span className="set-label">
              <bdi dir="ltr">{u.username}</bdi> {u.id === user.id && <span className="set-sub">{t('(you)')}</span>}
            </span>
            <span className="set-sub">{[u.isAdmin && t('admin'), u.twoFactor && t('2-step'), lastActive(u)].filter(Boolean).join(' · ')}</span>
          </span>
          <ChevronRight size={18} className="set-arrow flip-rtl" aria-hidden="true" />
        </button>
      ))}

      <Sheet open={!!picked} onClose={close} title={titles[step]}>
        {picked && step === 'about' && (
          <>
            <p className="set-note">
              {t('Joined {date}', { date: day(picked.createdAt) })} · {lastActive(picked)}
              <br />
              {t('{n} items · receipts {size}', { n: picked.items.toLocaleString(locale()), size: size(picked.receiptBytes) })}
            </p>
            {canTouch(picked) && picked.username !== 'owner' && (
              <SetRow icon={KeyRound} label={t('Password reset code')} sub={t('A one-time code to choose a new password with.')} onClick={() => setStep('code')} />
            )}
            {canTouch(picked) && picked.twoFactor && (
              <SetRow icon={ShieldOff} label={t('Turn off two-step sign-in')} sub={t('For someone who lost their phone.')} onClick={() => setStep('twoFactor')} />
            )}
            {canTouch(picked) && picked.username !== 'owner' && (
              <SetRow danger icon={UserX} label={t('Remove account')} sub={t('Deletes everything in it, for good.')} onClick={() => setStep('remove')} />
            )}
          </>
        )}
        {picked && step === 'code' && (reset ? (
          <ResetCodeView r={reset} />
        ) : (
          <ResetCodeForm
            u={picked}
            onDone={async (r) => {
              setReset(r);
              await qc.invalidateQueries({ queryKey: ['admin-audit'] });
            }}
          />
        ))}
        {picked && step === 'twoFactor' && (
          <PasswordAction
            text={t('For a lost phone: "{name}" can then sign in with the password only (and is signed out everywhere now).', { name: picked.username })}
            action={t('Turn off')}
            run={(password) => api(`/admin/users/${picked.id}/disable-2fa`, 'POST', { password })}
            onDone={() => done(t('Two-step sign-in is off for "{name}".', { name: picked.username }))}
          />
        )}
        {picked && step === 'remove' && (
          <RemoveUserForm u={picked} onDone={() => done(t('"{name}" was removed.', { name: picked.username }))} />
        )}
      </Sheet>
    </SetGroup>
  );
}

/** A reset code lets someone into that account, so the admin confirms with their own password first. */
function ResetCodeForm({ u, onDone }: { u: AdminUser; onDone: (r: ResetCode) => void }) {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setErr(t('Enter your password.'));
    setBusy(true);
    setErr(null);
    try {
      onDone(await api<ResetCode>(`/admin/users/${u.id}/reset-code`, 'POST', { password }));
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="form">
      <p className="small">{t('Make a one-time code so "{name}" can choose a new password.', { name: u.username })}</p>
      <Field icon="key" label={t('Your password')}>
        <input className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <FormError text={err} />
      <SaveButton label={t('Make code')} busy={busy} />
    </form>
  );
}

function ResetCodeView({ r }: { r: ResetCode }) {
  const { toast } = useOverlay();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(r.code);
      toast(t('Copied.'));
    } catch {
      toast(t('Copy it by hand.'));
    }
  };
  return (
    <div className="form">
      <p className="small">{t('Give this code to "{name}". On the sign-in screen they tap "Forgot password?" and enter it with a new password.', { name: r.username })}</p>
      <div className="reset-code" dir="ltr" aria-label={t('Reset code')}>
        {r.code}
      </div>
      <button type="button" className="btn tonal block" onClick={copy}>
        <Copy size={18} /> {t('Copy code')}
      </button>
      <p className="tiny mute">
        {t('Works once, until {time}. It is shown only now; making a new code cancels this one. Using it signs them out everywhere.', { time: when(r.expiresAt) })}
      </p>
    </div>
  );
}

/** An admin action confirmed with the admin's own password. */
function PasswordAction({ text, action, run, onDone }: { text: string; action: string; run: (password: string) => Promise<unknown>; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setErr(t('Enter your password.'));
    setBusy(true);
    try {
      await run(password);
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="form">
      <p className="small">{text}</p>
      <Field icon="key" label={t('Your password')}>
        <input className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <FormError text={err} />
      <SaveButton label={action} busy={busy} />
    </form>
  );
}

function RemoveUserForm({ u, onDone }: { u: AdminUser; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim().toLowerCase() !== u.username) return setErr(t('Type the username exactly to confirm.'));
    if (!password) return setErr(t('Enter your password.'));
    setBusy(true);
    try {
      await api(`/admin/users/${u.id}/delete`, 'POST', { confirmUsername: typed, password });
      onDone();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="form">
      <div className="danger-box">
        <Shield size={18} aria-hidden="true" />
        <p className="small">
          {t('This deletes "{name}" and everything in the account (expenses, receipts, savings, loans). It cannot be undone.', { name: u.username })}
        </p>
      </div>
      <Field label={t('Type "{name}" to confirm', { name: u.username })}>
        <input className="input" dir="ltr" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" />
      </Field>
      <Field icon="key" label={t('Your password')}>
        <input className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <FormError text={err} />
      <button className="btn danger block" disabled={busy}>
        {t('Remove account')}
      </button>
    </form>
  );
}

function AuditCard() {
  const q = useQuery({ queryKey: ['admin-audit'], queryFn: () => api<AuditEntry[]>('/admin/audit?limit=50') });
  const rows = q.data ?? [];
  return (
    <SetGroup title={t('Activity log')}>
      {q.isLoading && <p className="tiny mute">{t('Loading')}…</p>}
      {q.isError && <FormError text={(q.error as Error).message} />}
      {q.data && rows.length === 0 && <Empty text={t('No admin actions yet.')} />}
      {rows.map((e) => (
        <div key={e.id} className="audit-row">
          <span className="small">{auditText(e)}</span>
          <span className="tiny mute">{when(e.at)}</span>
        </div>
      ))}
    </SetGroup>
  );
}

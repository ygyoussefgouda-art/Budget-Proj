import { useQuery, useQueryClient } from '@tanstack/react-query';
import Brand, { BrandMark } from '../components/Brand';
import { Eye, EyeOff, Languages, MailCheck } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { AppOffer, GetAndroidAppLink, useAppOffer } from '../components/AndroidApp';
import Splash from '../components/Splash';
import { LoginSea } from '../components/LoginSea';
import { newPasswordError, PasswordRules } from '../components/PasswordRules';
import { FieldIcon, FormError } from '../components/ui';
import { getLang, langOptions, t, useI18n, type LangPref } from '../i18n';
import { APP_VERSION, MARK, VERSION_KEY } from '../version';

type Mode = 'signin' | 'signup';
const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthConfig {
  signupEnabled: boolean;
  emailRequired?: boolean;
  strongPasswords?: boolean;
  /** "Forgot password?" can email a code. */
  emailReset?: boolean;
}

/** Password input with a "Show" button at the end of its row. */
function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  describedBy,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  describedBy?: string;
  children?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  const id = `pw-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="field">
      <FieldIcon name="lock" />
      <div className="field-label-row">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        <button type="button" className="show-btn" aria-controls={id} aria-pressed={show} onClick={() => setShow((s) => !s)}>
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          {show ? t('Hide') : t('Show')}
        </button>
      </div>
      <input
        id={id}
        className="input"
        dir="ltr"
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        placeholder={t('Type here')}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
      />
      {children}
    </div>
  );
}

/** "Repeat password": says at once whether it matches (only once something is typed). */
function RepeatPassword({ value, onChange, password }: { value: string; onChange: (v: string) => void; password: string }) {
  const typed = value.length > 0;
  const same = value === password;
  return (
    <PasswordField label={t('Repeat password')} value={value} onChange={onChange} autoComplete="new-password" describedBy="pw-repeat-hint">
      <span id="pw-repeat-hint" className={`field-hint ${typed && !same ? 'is-bad' : ''}`} aria-live="polite">
        {!typed ? t('Type the same password again.') : same ? t('Passwords match.') : t('The two passwords do not match.')}
      </span>
    </PasswordField>
  );
}

export default function Login() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { pref: langPref, setPref: setLangPref } = useI18n();
  const config = useQuery({ queryKey: ['auth-config'], queryFn: () => api<AuthConfig>('/auth/config'), staleTime: Infinity });
  const cfg = config.data;
  const signupEnabled = cfg?.signupEnabled ?? true;
  const emailRequired = cfg?.emailRequired ?? true;
  const strong = cfg?.strongPasswords ?? true;

  const [mode, setMode] = useState<Mode>('signin');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const signup = mode === 'signup' && signupEnabled;
  const offer = useAppOffer();

  const signedIn = (r: unknown) => {
    // Start clean: nothing cached from an earlier account on this phone.
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    // Always land on Home, not on whatever page was open when you signed out (usually Settings).
    nav('/', { replace: true });
    qc.setQueryData(['me'], r);
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setErr(null);
    setNotice(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = username.trim().toLowerCase();
    const mail = email.trim().toLowerCase();
    if (signup) {
      if (emailRequired && !mail) return setErr(t('Enter your email address.'));
      if (mail && !EMAIL_RE.test(mail)) return setErr(t('That email address does not look right.'));
    }
    if (!name) return setErr(signup ? t('Enter your username.') : t('Enter your username or email.'));
    if (!password) return setErr(t('Enter your password.'));
    if (signup) {
      if (!USERNAME_RE.test(name)) {
        return setErr(t('Usernames are 3–30 characters: letters, numbers, dots, dashes or underscores.'));
      }
      const pwErr = newPasswordError(password, name, strong);
      if (pwErr) return setErr(pwErr);
      // 2.1.4 (owner's request): type the new password twice, so a typo can't lock you out.
      if (password !== password2) return setErr(t('The two passwords do not match.'));
    }
    setBusy(true);
    setErr(null);
    try {
      const body = signup
        ? { username: name, password, lang: getLang(), ...(mail ? { email: mail } : {}) }
        : { username: name, password };
      const r = await api<{ user?: unknown; twoFactor?: boolean; ticket?: string }>(signup ? '/auth/signup' : '/auth/login', 'POST', body);
      if (r.twoFactor && r.ticket) {
        // Right password; now the code from the authenticator app.
        setTicket(r.ticket);
        setBusy(false);
        return;
      }
      signedIn(r);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  // Android phone's browser, first visit: offer the app before the sign-in form.
  if (offer.show === 'loading') return <Splash />;
  if (offer.show) return <AppOffer release={offer.release} onContinue={offer.done} />;

  // Checking the password: the loading screen, then Home appears once your data is in.
  if (busy) return <Splash label={signup ? t('Creating your account…') : t('Signing in…')} />;

  if (ticket) {
    return (
      <main className="login">
        <SecondStep
          ticket={ticket}
          onDone={signedIn}
          onCancel={() => {
            setTicket(null);
            setPassword('');
            setErr(null);
          }}
        />
        <LoginSea filled={0.8} />
      </main>
    );
  }

  if (resetting) {
    return (
      <main className="login">
        <ResetPassword
          initial={username || email}
          byEmail={cfg?.emailReset ?? false}
          strong={strong}
          onCancel={() => setResetting(false)}
          onDone={(login) => {
            setResetting(false);
            setMode('signin');
            setUsername(login);
            setPassword('');
            setErr(null);
            setNotice(t('Password changed. Sign in with your new password.'));
          }}
        />
        <LoginSea filled={0.5} />
      </main>
    );
  }

  // 6.0.0 (owner's pick): the water rises a step with each field that is filled in
  const fields = signup ? [email, username, password, password2] : [username, password];
  const filled = fields.filter((v) => v.trim()).length / fields.length;

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit} noValidate>
        <div className="row between">
          <h1 className="brand login-brand">
            <BrandMark size={44} />
            <Brand />
            <span className="stage-badge" title={t(VERSION_KEY, { mark: MARK, v: APP_VERSION })}>
              {MARK}
            </span>
          </h1>
          <label className="lang-switch" title={t('Language')}>
            <Languages size={15} aria-hidden="true" />
            <select aria-label={t('Language')} value={langPref} onChange={(e) => setLangPref(e.target.value as LangPref)}>
              {langOptions().map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="login-tagline">{t('See where every pound goes')}</p>

        {signup && <p className="mute small">{t('Create your own account. Your budget starts empty and only you can see it.')}</p>}

        {signup && (
          <label className="field">
            <FieldIcon name="mail" />
            <span className="field-label">{t('Email')}</span>
            <input
              className="input"
              placeholder={t('Type here')}
              dir="ltr"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              autoFocus
              maxLength={254}
              onChange={(e) => setEmail(e.target.value)}
            />
            {/* Only promise an emailed code when the server can send one (it contradicted "Forgot password?" otherwise). */}
            {cfg?.emailReset && <span className="field-hint">{t('Used only to send you a code if you forget your password.')}</span>}
          </label>
        )}

        <label className="field">
          <FieldIcon name="person" />
          <span className="field-label">{signup ? t('Username') : t('Username or email')}</span>
          <input
            className="input"
            placeholder={t('Type here')}
            dir="ltr"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            autoFocus={!signup}
            maxLength={signup ? 30 : 254}
            onChange={(e) => setUsername(e.target.value)}
          />
          {signup && <span className="field-hint">{t('3–30 characters: letters, numbers, dots, dashes or underscores.')}</span>}
        </label>

        <PasswordField
          label={t('Password')}
          value={password}
          onChange={setPassword}
          autoComplete={signup ? 'new-password' : 'current-password'}
          describedBy={signup ? 'signup-pw-rules' : undefined}
        >
          {signup && (strong ? <PasswordRules password={password} id="signup-pw-rules" /> : <span className="field-hint">{t('At least 10 characters.')}</span>)}
        </PasswordField>
        {signup && <RepeatPassword value={password2} onChange={setPassword2} password={password} />}

        {notice && !err && <p className="small notice">{notice}</p>}
        <FormError text={err} />
        <button className="btn primary block" disabled={busy}>
          {busy ? (signup ? t('Creating account…') : t('Signing in…')) : signup ? t('Create account') : t('Sign in')}
        </button>
        {!signup && (
          <button type="button" className="link-btn tiny center-self" onClick={() => setResetting(true)}>
            {t('Forgot password?')}
          </button>
        )}
      </form>
      <LoginSea filled={filled}>
        {signupEnabled && (
          <p key={mode}>
            {signup ? t('Already have an account?') : t('New here?')}{' '}
            <button type="button" className="link-btn" onClick={() => switchMode(signup ? 'signin' : 'signup')}>
              {signup ? t('Sign in') : t('Create an account')}
            </button>
          </p>
        )}
        <GetAndroidAppLink />
      </LoginSea>
    </main>
  );
}

/**
 * "Forgot password?". With email set up on the server: enter your email, get a code by email.
 * Otherwise (or for accounts without an email): a one-time code from the person who runs the app.
 */
function ResetPassword({
  initial,
  byEmail,
  strong,
  onCancel,
  onDone,
}: {
  initial: string;
  byEmail: boolean;
  strong: boolean;
  onCancel: () => void;
  onDone: (login: string) => void;
}) {
  const [step, setStep] = useState<'ask' | 'code'>(byEmail ? 'ask' : 'code');
  const [login, setLogin] = useState(initial);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    // Username or email: the code goes to the email registered on that account.
    const who = login.trim().toLowerCase();
    if (!who) return setErr(t('Enter your username or email.'));
    if (who.includes('@') && !EMAIL_RE.test(who)) return setErr(t('That email address does not look right.'));
    setBusy(true);
    setErr(null);
    try {
      await api('/auth/forgot', 'POST', { login: who });
      setLogin(who);
      setStep('code');
      setSent(true);
    } catch (x) {
      setErr((x as Error).message);
    }
    setBusy(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const who = login.trim().toLowerCase();
    if (!who) return setErr(byEmail ? t('Enter your username or email.') : t('Enter your username.'));
    if (!code.trim()) return setErr(t('Enter the reset code.'));
    const pwErr = newPasswordError(password, who.includes('@') ? '' : who, strong);
    if (pwErr) return setErr(pwErr);
    if (password !== password2) return setErr(t('The two passwords do not match.'));
    setBusy(true);
    setErr(null);
    try {
      await api('/auth/reset', 'POST', { username: who, code: code.trim(), password });
      onDone(who);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  if (step === 'ask') {
    return (
      <form className="login-card" onSubmit={sendCode} noValidate>
        <h1>{t('Reset your password')}</h1>
        <p className="small mute">{t("Enter your username or email. We email a code to the address on your account. It works once, for 30 minutes.")}</p>
        <label className="field">
          <FieldIcon name="person" />
          <span className="field-label">{t('Username or email')}</span>
          <input
            className="input"
            placeholder={t('Type here')}
            dir="ltr"
            type="text"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            value={login}
            autoFocus
            maxLength={254}
            onChange={(e) => setLogin(e.target.value)}
          />
        </label>
        <FormError text={err} />
        <button className="btn primary block" disabled={busy}>
          {busy ? t('Sending…') : t('Email me a code')}
        </button>
        <button type="button" className="link-btn tiny center-self" onClick={() => { setErr(null); setStep('code'); }}>
          {t('I already have a code')}
        </button>
        <p className="tiny mute">{t('No email on your account? Ask the person who runs this app for a reset code.')}</p>
        <button type="button" className="btn ghost block" onClick={onCancel}>
          {t('Back to sign in')}
        </button>
      </form>
    );
  }

  return (
    <form className="login-card" onSubmit={submit} noValidate>
      <h1>{t('Reset your password')}</h1>
      {sent ? (
        <div className="code-sent" role="status">
          <MailCheck size={22} aria-hidden="true" />
          <div>
            <strong>{t('We emailed you a code')}</strong>
            <p>{t('It went to the email on your account, from Masrofy. It can take a minute.')}</p>
            <p><strong>{t("Can't see it? Look in your spam folder.")}</strong></p>
          </div>
        </div>
      ) : (
        <p className="small mute">
          {byEmail
            ? t('Enter the code from your email (or from the person who runs this app) and choose a new password.')
            : t('Ask the person who runs this app for a reset code. It works once, for 1 hour.')}
        </p>
      )}
      <label className="field">
        <FieldIcon name="person" />
        <span className="field-label">{byEmail ? t('Username or email') : t('Username')}</span>
        <input className="input" placeholder={t('Type here')} dir="ltr" autoComplete="username" autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} maxLength={254} />
      </label>
      <label className="field">
        <FieldIcon name="key" />
        <span className="field-label">{t('Reset code')}</span>
        <input className="input" dir="ltr" autoComplete="one-time-code" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXX-XXXXX" maxLength={40} />
      </label>
      <PasswordField label={t('New password')} value={password} onChange={setPassword} autoComplete="new-password" describedBy="reset-pw-rules">
        {strong ? <PasswordRules password={password} id="reset-pw-rules" /> : <span className="field-hint">{t('At least 10 characters.')}</span>}
      </PasswordField>
      <RepeatPassword value={password2} onChange={setPassword2} password={password} />
      <p className="tiny mute">{t('All phones and computers signed in to this account will be signed out.')}</p>
      <FormError text={err} />
      <button className="btn primary block" disabled={busy}>
        {t('Set new password')}
      </button>
      {byEmail && (
        <button type="button" className="link-btn tiny center-self" onClick={() => { setErr(null); setSent(false); setStep('ask'); }}>
          {t("Didn't get a code? Send a new one")}
        </button>
      )}
      <button type="button" className="btn ghost block" onClick={onCancel}>
        {t('Back to sign in')}
      </button>
    </form>
  );
}

/** Two-step sign-in: the 6-digit code from the authenticator app, or a backup code. */
function SecondStep({ ticket, onDone, onCancel }: { ticket: string; onDone: (r: unknown) => void; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setErr(t('Enter the code from your authenticator app.'));
    setBusy(true);
    setErr(null);
    try {
      onDone(await api('/auth/login/2fa', 'POST', { ticket, code: code.trim() }));
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
      setCode('');
    }
  };
  return (
    <form className="login-card" onSubmit={submit} noValidate>
      <h1>{t('Two-step sign-in')}</h1>
      <p className="small mute">{t('Open your authenticator app and enter the 6-digit code for Masrofy. Lost your phone? Use one of your backup codes.')}</p>
      <label className="field is-code">
        <span className="field-label">{t('Code')}</span>
        <input
          className="input"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          placeholder="000000"
          maxLength={20}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <FormError text={err} />
      <button className="btn primary block" disabled={busy}>
        {t('Sign in')}
      </button>
      <button type="button" className="btn ghost block" onClick={onCancel}>
        {t('Back to sign in')}
      </button>
    </form>
  );
}

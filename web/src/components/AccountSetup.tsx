import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Account } from '../domain/calc';
import { parseSignedMoney } from '../domain/money';
import { t } from '../i18n';
import { clearKit } from '../offline';
import { useApp } from '../state';
import Brand, { BrandMark } from './Brand';
import { Field, FormError, MoneyInput, SaveButton } from './ui';

/**
 * 5.7.1 (owner: "forcing people to use the accounts feature"): shown instead of the app until there is an active account.
 * One screen, three common places money sits; only the ones filled in are made (0 counts, empty doesn't).
 */
export function AccountSetup() {
  const { user, refresh } = useApp();
  const qc = useQueryClient();
  const places: { kind: Account['kind']; name: string }[] = [
    { kind: 'bank', name: t('Bank') },
    { kind: 'cash', name: t('Cash') },
    { kind: 'wallet', name: t('Phone wallet') },
  ];
  const [amounts, setAmounts] = useState<string[]>(['', '', '']);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const accounts = [];
    for (const [i, p] of places.entries()) {
      if (!amounts[i].trim()) continue;
      const balance = parseSignedMoney(amounts[i]);
      if (balance === null) return setErr(t('Use numbers only (leave a field empty for 0).'));
      accounts.push({ ...p, balance });
    }
    if (!accounts.length) return setErr(t('Fill in at least one. If you have nothing right now, type 0.'));
    setErr(null);
    setBusy(true);
    try {
      await api('/accounts/setup', 'POST', { accounts });
      await refresh();
    } catch (x) {
      setErr((x as Error).message);
    }
    setBusy(false);
  };
  const signOut = async () => {
    await api('/auth/logout', 'POST').catch(() => undefined);
    qc.setQueryData(['me'], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    await clearKit();
  };

  return (
    <main className="account-setup">
      <span className="brand-line" aria-hidden="true">
        <BrandMark size={28} />
        <Brand />
      </span>
      <div>
        <h1>{t('Where is your money?')}</h1>
        <p className="mute">{t('Type what you have in each place today. Masrofy adds it up on Home, and your expenses and income keep it up to date.')}</p>
      </div>
      <form onSubmit={submit} className="form">
        {places.map((p, i) => (
          <Field key={p.kind} label={p.name}>
            <MoneyInput value={amounts[i]} onChange={(v) => setAmounts((a) => a.map((x, j) => (j === i ? v : x)))} suffix={user.currency} placeholder="" />
          </Field>
        ))}
        <p className="small mute">{t("Leave a place empty if you don't use it. You can rename them or add more later in Accounts.")}</p>
        <FormError text={err} />
        <SaveButton label={t('Continue')} busy={busy} />
      </form>
      <button type="button" className="btn text" onClick={() => void signOut()}>
        {t('Sign out')}
      </button>
    </main>
  );
}

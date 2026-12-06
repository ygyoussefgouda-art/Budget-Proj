import { Banknote, Landmark, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import type { Account } from '../domain/calc';
import { t } from '../i18n';
import { useApp, type User } from '../state';

/**
 * 4.0.0 Accounts: "Paid from" / "Goes into" on the entry forms. It only shows when the user has at least one
 * active account, so the forms look exactly as before for everyone who never adds one. A new entry starts on
 * the account used last on this phone, else the first one.
 */
export const ACCOUNT_ICONS: Record<Account['kind'], LucideIcon> = { cash: Banknote, bank: Landmark, wallet: Smartphone, other: Wallet };

/** Active (not archived) accounts from /state; an older server sends none. */
export function useAccounts(): Account[] {
  const { data } = useApp();
  return (data?.accounts ?? []).filter((a) => !a.archived);
}

const lastKey = (u: Pick<User, 'id'>) => `bm-last-account:${u.id}`;

/** The account a new entry starts on: the last one used here if it still exists, else the first, else none. */
export function defaultAccountId(u: Pick<User, 'id'>, accounts: Pick<Account, 'id'>[]): number | null {
  if (!accounts.length) return null;
  try {
    const v = Number(localStorage.getItem(lastKey(u)));
    if (accounts.some((a) => a.id === v)) return v;
  } catch {
    /* private mode */
  }
  return accounts[0].id;
}

export function rememberAccount(u: Pick<User, 'id'>, id: number | null | undefined) {
  if (!id) return;
  try {
    localStorage.setItem(lastKey(u), String(id));
  } catch {
    /* private mode: just don't remember */
  }
}

/** Account name for a row's meta line, only worth showing when there is more than one account. */
export function useAccountName(): (id: number | null | undefined) => string | null {
  const accounts = useAccounts();
  return (id) => (accounts.length > 1 && id ? (accounts.find((a) => a.id === id)?.name ?? null) : null);
}

export function AccountPicker({
  value,
  onChange,
  incoming = false,
  label,
}: {
  value: number | null;
  onChange: (id: number | null) => void;
  /** Money coming in ("Goes into") rather than going out ("Paid from"). */
  incoming?: boolean;
  label?: string;
}) {
  const accounts = useAccounts();
  if (!accounts.length) return null;
  const title = label ?? (incoming ? t('Goes into') : t('Paid from'));
  return (
    <div className="field" role="group" aria-label={title}>
      <span className="field-label">{title}</span>
      <div className="chips wrap account-chips">
        {accounts.map((a) => {
          const Icon = ACCOUNT_ICONS[a.kind] ?? Wallet;
          const on = value === a.id;
          return (
            <button key={a.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(a.id)}>
              <Icon size={15} aria-hidden="true" />
              <span>{a.name}</span>
            </button>
          );
        })}
        <button type="button" className={`chip ${value === null ? 'on' : ''}`} aria-pressed={value === null} onClick={() => onChange(null)}>
          {t('No account')}
        </button>
      </div>
    </div>
  );
}

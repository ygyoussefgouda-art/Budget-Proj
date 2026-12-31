/**
 * 3.0.0 Shared budgets (docs/PLAN-3.0.md, Part 2): More → Groups. Your groups with your balance in each,
 * invitations to accept, a new group, and joining with a code. Online only (the server keeps the shared list).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Avatar } from '../components/Avatar';
import { Sheet, useOverlay } from '../components/Overlays';
import { Card, Empty, Field, FormError, IconButton, MotionList, PageHeader, SaveButton } from '../components/ui';
import { toneFor, type GroupInvitation, type GroupSummary } from '../domain/groups';
import { fmtMoney } from '../domain/money';
import { t } from '../i18n';

/** "You're owed 340 EGP" / "You owe 120 EGP" / "All square". */
export function myBalanceText(balance: number, currency: string) {
  if (balance > 0) return t("You're owed {amount}", { amount: fmtMoney(balance, currency) });
  if (balance < 0) return t('You owe {amount}', { amount: fmtMoney(-balance, currency) });
  return t('All square');
}

export const membersText = (n: number) => (n === 1 ? t('1 member') : t('{n} members', { n }));

export const useGroups = () => useQuery({ queryKey: ['groups'], queryFn: () => api<{ groups: GroupSummary[]; invitations: GroupInvitation[] }>('/groups') });

export default function Groups() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { toast } = useOverlay();
  const q = useGroups();
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  const answer = async (id: number, accept: boolean) => {
    setBusy(id);
    try {
      await api(`/groups/${id}/${accept ? 'accept' : 'decline'}`, 'POST');
      await qc.invalidateQueries({ queryKey: ['groups'] });
      if (accept) nav(`/groups/${id}`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const groups = q.data?.groups ?? [];
  const invitations = q.data?.invitations ?? [];
  // Groups can each have their own currency, and those don't add up together
  const sums = new Map<string, { owe: number; get: number }>();
  for (const g of groups) {
    const s = sums.get(g.currency) ?? { owe: 0, get: 0 };
    if (g.balance < 0) s.owe -= g.balance;
    else s.get += g.balance;
    sums.set(g.currency, s);
  }
  const totals = [...sums.entries()];
  const biggest = (cur: string) => Math.max(...groups.filter((g) => g.currency === cur).map((g) => Math.abs(g.balance)));
  return (
    <div className="page">
      <PageHeader title={t('Groups')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      {q.isError && <p className="form-error">{(q.error as Error).message}</p>}

      {invitations.map((i) => (
        <Card key={i.id} className="group-invitation">
          <strong className="block">{i.invitedBy ? t('{name} invited you to {group}', { name: i.invitedBy, group: i.name }) : t('You are invited to {group}', { group: i.name })}</strong>
          <span className="small mute">{membersText(i.members)}</span>
          <div className="row gap" style={{ marginTop: 12 }}>
            <button type="button" className="btn primary grow" disabled={busy === i.id} onClick={() => answer(i.id, true)}>
              {t('Join')}
            </button>
            <button type="button" className="btn tonal grow" disabled={busy === i.id} onClick={() => answer(i.id, false)}>
              {t('No thanks')}
            </button>
          </div>
        </Card>
      ))}

      {q.data && groups.length === 0 && <Empty text={t('Split shared costs with friends: a flat, a trip, study snacks. Make a group or join one with a code.')} />}
      {totals.map(([cur, x]) => (
        <div key={cur} className="two-sums">
          <div>
            {t('You owe')}
            <strong className={x.owe > 0 ? 'owe-text' : 'mute'}>{fmtMoney(x.owe, cur)}</strong>
          </div>
          <div>
            {t('You get back')}
            <strong className={x.get > 0 ? undefined : 'mute'}>{fmtMoney(x.get, cur)}</strong>
          </div>
        </div>
      ))}
      <MotionList className="group-cards">
        {groups.map((g) => (
          <Link key={g.id} data-motion-key={g.id} to={`/groups/${g.id}`} className="group-card">
            <span className="group-top">
              <strong><bdi>{g.name}</bdi></strong>
              <span className="faces" aria-hidden="true">
                {(g.people ?? []).map((p) => (
                  <Avatar key={p.id} name={p.name} url={p.avatarUrl} className={`avatar is-pastel tone-${toneFor(p.tone ?? p.id)}`} />
                ))}
                {g.members > 4 && <span className="avatar">+{g.members - 4}</span>}
              </span>
            </span>
            <span className="group-sum">{myBalanceText(g.balance, g.currency)}</span>
            <span className="small mute">{membersText(g.members)}</span>
            {/* From the middle: what you get back to the end, what you owe to the start; the longest is the biggest of them */}
            <span className="balance-bar" aria-hidden="true">
              {g.balance !== 0 && <i className={g.balance > 0 ? 'is-back' : 'is-owed'} style={{ width: `${Math.max(3, (Math.abs(g.balance) / biggest(g.currency)) * 46)}%` }} />}
            </span>
          </Link>
        ))}
      </MotionList>
      <div className="grid2 groups-end">
        <button type="button" className="btn primary block" onClick={() => setCreating(true)}>
          <Plus size={18} aria-hidden="true" /> {t('New group')}
        </button>
        <button type="button" className="btn tonal block" onClick={() => setJoining(true)}>
          {t('Join with a code')}
        </button>
      </div>
      <p className="tiny mute">{t('Your share is what counts in your own budget, never the whole bill.')}</p>

      <Sheet open={creating} onClose={() => setCreating(false)} title={t('New group')}>
        {creating && <NewGroupForm onDone={(id) => (setCreating(false), id && nav(`/groups/${id}`))} />}
      </Sheet>
      <Sheet open={joining} onClose={() => setJoining(false)} title={t('Join with a code')}>
        {joining && <JoinForm onDone={(id) => (setJoining(false), id && nav(`/groups/${id}`))} />}
      </Sheet>
    </div>
  );
}

function NewGroupForm({ onDone }: { onDone: (id?: number) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr(t('Enter a name.'));
    setBusy(true);
    try {
      const { id } = await api<{ id: number }>('/groups', 'POST', { name: name.trim() });
      await qc.invalidateQueries({ queryKey: ['groups'] });
      onDone(id);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field icon="note" label={t('Group name')} hint={t('For example: Flat 4B, Dahab trip, Study snacks.')}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
      </Field>
      <FormError text={err} />
      <SaveButton label={t('Make group')} busy={busy} />
    </form>
  );
}

/** Type a code (or open a /join link): see which group it is, then join. */
function JoinForm({ onDone, initial = '' }: { onDone: (id?: number) => void; initial?: string }) {
  const qc = useQueryClient();
  const [code, setCode] = useState(initial);
  const [found, setFound] = useState<{ groupId: number; name: string; members: number; alreadyMember: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = code.trim().toUpperCase().replace(/\s+/g, '');

  // An invite link already carries the code: look it up straight away.
  useEffect(() => {
    if (initial) void look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const look = async (e?: FormEvent) => {
    e?.preventDefault();
    if (clean.replace(/-/g, '').length < 10) return setErr(t('Codes have 10 letters and numbers.'));
    setBusy(true);
    setErr(null);
    try {
      setFound(await api(`/invites/${encodeURIComponent(clean)}`));
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const join = async () => {
    setBusy(true);
    try {
      const { id } = await api<{ id: number }>(`/invites/${encodeURIComponent(clean)}/join`, 'POST');
      await qc.invalidateQueries({ queryKey: ['groups'] });
      onDone(id);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  if (found) {
    return (
      <div className="form">
        <Card className="join-preview">
          <strong className="big-name block">{found.name}</strong>
          <span className="small mute">{membersText(found.members)}</span>
        </Card>
        <FormError text={err} />
        {found.alreadyMember ? (
          <button type="button" className="btn primary block" onClick={() => onDone(found.groupId)}>
            {t('You are already in it. Open it')}
          </button>
        ) : (
          <button type="button" className="btn primary block" disabled={busy} onClick={join}>
            {t('Join {group}', { group: found.name })}
          </button>
        )}
        <button type="button" className="btn text block" onClick={() => onDone()}>
          {t('Not now')}
        </button>
      </div>
    );
  }
  return (
    <form className="form" onSubmit={look}>
      <Field icon="key" label={t('Invite code')} hint={t('Ask the group owner for the code, like ABCDE-23456.')}>
        <input className="input code-input" value={code} onChange={(e) => setCode(e.target.value)} maxLength={20} autoCapitalize="characters" autoComplete="off" autoFocus />
      </Field>
      <FormError text={err} />
      <SaveButton label={busy ? t('Checking…') : t('Next')} busy={busy} />
    </form>
  );
}

/** /join/:code (an invite link opened in the app or the browser). */
export function JoinGroup() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  return (
    <div className="page">
      <PageHeader title={t('Join a group')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/groups')} flip />} />
      <Card>
        <JoinForm initial={code} onDone={(id) => nav(id ? `/groups/${id}` : '/groups', { replace: true })} />
      </Card>
    </div>
  );
}

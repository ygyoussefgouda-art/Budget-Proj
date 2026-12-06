/**
 * 3.0.0 Shared budgets (docs/PLAN-3.0.md, Part 2): More → Groups. Your groups with your balance in each,
 * invitations to accept, a new group, and joining with a code. Online only (the server keeps the shared list).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Ticket, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Sheet, useOverlay } from '../components/Overlays';
import { AddButton, Card, Empty, Field, FormError, IconButton, PageHeader, SaveButton, SectionTitle } from '../components/ui';
import { type GroupInvitation, type GroupSummary } from '../domain/groups';
import { fmtMoney } from '../domain/money';
import { t } from '../i18n';

/** "You're owed 340 EGP" / "You owe 120 EGP" / "All square". */
export function myBalanceText(balance: number, currency: string) {
  if (balance > 0) return t("You're owed {amount}", { amount: fmtMoney(balance, currency) });
  if (balance < 0) return t('You owe {amount}', { amount: fmtMoney(-balance, currency) });
  return t('All square');
}

export const membersText = (n: number) => (n === 1 ? t('1 member') : t('{n} members', { n }));

export const useGroups =() => useQuery({ queryKey: ['groups'], queryFn: () => api<{ groups: GroupSummary[]; invitations: GroupInvitation[] }>('/groups') });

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

      <SectionTitle trailing={<AddButton onClick={() => setCreating(true)} title={t('New group')} />}>{t('Your groups')}</SectionTitle>
      {q.data && groups.length === 0 && <Empty text={t('Split shared costs with friends: a flat, a trip, study snacks. Make a group or join one with a code.')} />}
      {/* 4.0.1 (Impeccable distill): plain rows in one group, the balance and the members on one line */}
      {groups.length > 0 && (
      <nav className="more-rows group-rows" aria-label={t('Your groups')}>
        {groups.map((g) => (
          <button key={g.id} type="button" className="more-row" onClick={() => nav(`/groups/${g.id}`)}>
            <Users size={20} className="more-row-icon" aria-hidden="true" />
            <span className="grow more-row-text">
              <span className="more-row-label">{g.name}</span>
              <span className="small block mute">
                <span className={g.balance > 0 ? 'owed-text' : undefined}>{myBalanceText(g.balance, g.currency)}</span> · {membersText(g.members)}
              </span>
            </span>
            <ChevronRight size={18} className="flip-rtl mute" aria-hidden="true" />
          </button>
        ))}
      </nav>
      )}
      <button type="button" className="btn tonal block" style={{ marginTop: 14 }} onClick={() => setJoining(true)}>
        <Ticket size={18} /> {t('Join with a code')}
      </button>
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
      <Field label={t('Group name')} hint={t('For example: Flat 4B, Dahab trip, Study snacks.')}>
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
      <Field label={t('Invite code')} hint={t('Ask the group owner for the code, like ABCDE-23456.')}>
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

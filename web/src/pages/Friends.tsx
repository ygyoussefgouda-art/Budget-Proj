/**
 * 3.0.0 Phase D (docs/PLAN-3.0.md, Part 3): More → Friends. Friend requests (by exact username, the other
 * person accepts) and loan requests between friends: ask → they approve or decline → they send the money and
 * tap "I sent it" (with the transfer screenshot) → it becomes a loan you both see → you confirm it arrived.
 * 6.1.0 (owner's pick): friends are faces, each saying what is between you; tap one to ask for a loan or remove them.
 */
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, HandCoins, ImagePlus, Plus, UserMinus, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, loanProofUrl, uploadLoanProof } from '../api';
import { Avatar } from '../components/Avatar';
import { Sheet, useOverlay } from '../components/Overlays';
import { Card, Empty, Field, FormError, IconButton, MoneyInput, MotionList, PageHeader, SaveButton, SectionTitle } from '../components/ui';
import { balances } from '../domain/calc';
import { toneFor } from '../domain/groups';
import { parseMoney } from '../domain/money';
import { t } from '../i18n';
import { hapticPattern } from '../native';
import { prepareReceipt } from '../receipt';
import { takeSharedImage, useSharedImage } from '../shareTarget';
import { useFriends, useLoanRequests, type Friend, type LoanRequest } from '../social';
import { useApp } from '../state';

export default function Friends() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { toast, confirm } = useOverlay();
  const { data, fmt, refresh } = useApp();
  const f = useFriends();
  const lr = useLoanRequests();
  const shared = useSharedImage();
  const [username, setUsername] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Friend | null>(null);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Friend | null>(null);
  const [proof, setProof] = useState<LoanRequest | null>(null);

  const reload = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ['friends'] }), qc.invalidateQueries({ queryKey: ['loan-requests'] }), qc.invalidateQueries({ queryKey: ['inbox'] })]);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      await reload();
      if (done) toast(done);
    } catch (x) {
      toast((x as Error).message);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return setErr(t('Enter their username.'));
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ status: string; username: string }>('/friends', 'POST', { username: username.trim() });
      setUsername('');
      setAdding(false);
      toast(r.status === 'accepted' ? t('You and {name} are now friends.', { name: r.username }) : t('Friend request sent to {name}.', { name: r.username }));
      await reload();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const unfriend = async (fr: Friend) => {
    const ok = await confirm(
      t('Remove {name} from your friends?', { name: fr.username }),
      t('Loans you already share stay as they are. You can add each other again later.'),
      t('Remove'),
    );
    if (ok) await run(() => api(`/friends/${fr.id}`, 'DELETE'));
  };

  const requests = lr.data?.requests ?? [];
  const open = requests.filter((r) => ['requested', 'approved', 'sent'].includes(r.status));
  const done = requests.filter((r) => !['requested', 'approved', 'sent'].includes(r.status)).slice(0, 10);
  const friends = f.data?.friends ?? [];
  const waitingFor = f.data?.outgoing ?? [];
  // What is between me and a friend: only the loans we both see
  const ours = (data?.loans ?? []).filter((l) => l.linked);
  const between = (name: string) => {
    const of = (borrowed: boolean) => balances(ours, borrowed).find((p) => p.name.toLowerCase() === name.toLowerCase())?.owed ?? 0;
    return of(false) - of(true);
  };
  const betweenText = (fr: Friend) => {
    const n = between(fr.username);
    return n > 0 ? t('Owes you {amount}', { amount: fmt(n) }) : n < 0 ? t('You owe {amount}', { amount: fmt(-n) }) : t('All square');
  };

  return (
    <div className="page">
      <PageHeader title={t('Friends')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/more')} flip />} />
      {(f.isError || lr.isError) && <p className="form-error">{((f.error ?? lr.error) as Error).message}</p>}

      {shared && (
        <Card className="shared-image-card">
          <strong className="block">{t('Screenshot ready to attach')}</strong>
          <span className="small mute">{t('Pick the loan request below that it belongs to.')}</span>
          <button type="button" className="btn text small" onClick={() => takeSharedImage()}>
            {t('Discard it')}
          </button>
        </Card>
      )}

      {(f.data?.incoming ?? []).map((r) => (
        <div key={r.id} className="ask-card">
          <Avatar name={r.username} url={r.avatarUrl} className={`avatar is-pastel tone-${toneFor(r.userId)}`} />
          <strong className="grow">{t('{name} wants to be friends', { name: r.username })}</strong>
          <button type="button" className="btn primary small" onClick={() => run(() => api(`/friends/${r.id}/accept`, 'POST'), t('You and {name} are now friends.', { name: r.username }))}>
            {t('Accept')}
          </button>
          <button type="button" className="btn tonal small" aria-label={t('No thanks')} onClick={() => run(() => api(`/friends/${r.id}`, 'DELETE'))}>
            {t('No')}
          </button>
        </div>
      ))}

      {f.data && friends.length + waitingFor.length === 0 && <Empty text={t('Add friends by their exact username to share loans and ask each other for one.')} art="wallet" />}
      <MotionList className="faces">
        {friends.map((fr) => (
          <button key={fr.id} type="button" data-motion-key={fr.id} className="face" onClick={() => setPicked(fr)}>
            <Avatar name={fr.username} url={fr.avatarUrl} className={`avatar is-pastel tone-${toneFor(fr.userId)}`} />
            <strong><bdi>{fr.username}</bdi></strong>
            <span>{betweenText(fr)}</span>
          </button>
        ))}
        {waitingFor.map((fr) => (
          <button key={fr.id} type="button" data-motion-key={fr.id} className="face is-waiting" onClick={() => setPicked(fr)}>
            <Avatar name={fr.username} className="avatar" />
            <strong><bdi>{fr.username}</bdi></strong>
            <span>{t('Hasn’t answered yet')}</span>
          </button>
        ))}
        <button type="button" data-motion-key="add" className="face face-add" onClick={() => setAdding(true)} aria-label={t('Add a friend')}>
          <span className="avatar"><Plus size={26} aria-hidden="true" /></span>
          <strong>{t('Add')}</strong>
          <span>{t('by username')}</span>
        </button>
      </MotionList>

      {(open.length > 0 || done.length > 0) && <SectionTitle>{t('Loan requests')}</SectionTitle>}
      {open.map((r) => (
        <RequestCard key={r.id} r={r} fmt={fmt} onChanged={async () => (await reload(), await refresh())} onProof={() => setProof(r)} />
      ))}
      {done.length > 0 && (
        <details className="settled-list">
          <summary>
            <span className="grow">{t('Earlier requests')}</span>
            <span className="settled-count">{done.length}</span>
          </summary>
          <div className="list">
            {done.map((r) => (
              <div key={r.id} className="list-item invite-row">
                <span className="grow small">
                  {r.incoming ? t('{name} asked you for {amount}', { name: r.friend, amount: fmt(r.amount) }) : t('You asked {name} for {amount}', { name: r.friend, amount: fmt(r.amount) })}
                  <span className="tiny mute block">{statusText(r)}</span>
                </span>
                {r.hasProof && (
                  <button type="button" className="btn text small" onClick={() => setProof(r)}>
                    {t('Screenshot')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      <Sheet open={!!picked} onClose={() => setPicked(null)} title={picked?.username ?? ''}>
        {picked && (
          <div className="form">
            {waitingFor.some((x) => x.id === picked.id) ? (
              <>
                <p className="small mute">{t('Request sent, waiting for them')}</p>
                <button type="button" className="btn tonal block" onClick={() => (setPicked(null), void run(() => api(`/friends/${picked.id}`, 'DELETE')))}>
                  <X size={18} aria-hidden="true" /> {t('Take back the request to {name}', { name: picked.username })}
                </button>
              </>
            ) : (
              <>
                <div className="friend-card">
                  <Avatar name={picked.username} url={picked.avatarUrl} className={`avatar is-pastel tone-${toneFor(picked.userId)}`} />
                  <strong>{betweenText(picked)}</strong>
                </div>
                <button type="button" className="btn primary block" onClick={() => (setPicked(null), setAsking(picked))}>
                  <HandCoins size={18} aria-hidden="true" /> {t('Ask for a loan')}
                </button>
                <button type="button" className="btn text danger-text block" onClick={() => (setPicked(null), void unfriend(picked))}>
                  <UserMinus size={18} aria-hidden="true" /> {t('Remove {name} from your friends', { name: picked.username })}
                </button>
              </>
            )}
          </div>
        )}
      </Sheet>
      <Sheet open={adding} onClose={() => (setAdding(false), setErr(null))} title={t('Add a friend')}>
        {adding && (
          <form className="form" onSubmit={add}>
            <Field icon="person" label={t('Username')} hint={t('Their exact username. They get a request in the app and choose to accept.')}>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={60} autoCapitalize="none" autoComplete="off" autoFocus dir="ltr" />
            </Field>
            <FormError text={err} />
            <SaveButton label={t('Send friend request')} busy={busy} />
          </form>
        )}
      </Sheet>
      <Sheet open={!!asking} onClose={() => setAsking(null)} title={asking ? t('Ask {name} for a loan', { name: asking.username }) : ''}>
        {asking && (
          <AskForm
            friend={asking}
            onDone={async (sent) => {
              setAsking(null);
              if (sent) await run(async () => undefined, t('Request sent. {name} will see it in Masrofy.', { name: asking.username }));
            }}
          />
        )}
      </Sheet>
      <Sheet open={!!proof} onClose={() => setProof(null)} title={t('Transfer screenshot')}>
        {proof && <img className="proof-img" src={loanProofUrl(proof.id, proof.updatedAt)} alt={t('Transfer screenshot')} />}
      </Sheet>
    </div>
  );
}

/** Where a request stands, in a few words. */
function statusText(r: LoanRequest): string {
  switch (r.status) {
    case 'requested':
      return r.incoming ? t('Waiting for your answer') : t('Waiting for {name} to answer', { name: r.friend });
    case 'approved':
      return r.incoming ? t('You approved it. Send the money, then tap "I sent it".') : t('{name} approved. Waiting for the money.', { name: r.friend });
    case 'declined':
      return r.reason ? t('Declined: {reason}', { reason: r.reason }) : t('Declined');
    case 'cancelled':
      return t('Cancelled');
    case 'sent':
      return r.incoming ? t('Sent. Waiting for {name} to confirm.', { name: r.friend }) : t('{name} says they sent it.', { name: r.friend });
    default:
      return t('Received');
  }
}

function RequestCard({ r, fmt, onChanged, onProof }: { r: LoanRequest; fmt: (n: number) => string; onChanged: () => Promise<unknown>; onProof: () => void }) {
  const { toast, confirm } = useOverlay();
  const shared = useSharedImage();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body?: unknown, done?: string) => {
    setBusy(true);
    try {
      await api(`/loan-requests/${r.id}/${path}`, 'POST', body);
      await onChanged();
      if (done) toast(done);
    } catch (x) {
      toast((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const attach = async (blob: Blob) => {
    setBusy(true);
    try {
      await uploadLoanProof(r.id, blob);
      await onChanged();
      toast(t('Screenshot attached.'));
    } catch (x) {
      toast((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pick = async (f: File | undefined) => {
    if (f) await attach(await prepareReceipt(f));
  };
  // 3.0.0 Phase E (critique): approving commits real money, so it asks first and says what happens next.
  const approve = async () => {
    const ok = await confirm(
      t('Lend {name} {amount}?', { name: r.friend, amount: fmt(r.amount) }),
      t('You send it yourself (InstaPay, Vodafone Cash or cash), then tap "I sent it". It shows in Loans for both of you.'),
      t('Approve'),
    );
    if (ok) await act('answer', { approve: true }, t('Approved. Send the money, then tap "I sent it".'));
  };
  const decline = async () => {
    const ok = await confirm(t('Decline {name}’s request?', { name: r.friend }), t('They’ll see that you said no.'), t('Decline'));
    if (ok) await act('answer', { approve: false }, t('Declined.'));
  };
  const canAttach = ['approved', 'sent', 'received'].includes(r.status);

  return (
    <Card className="loan-request">
      <div className="row between">
        <strong>{r.incoming ? t('{name} asks to borrow', { name: r.friend }) : t('You asked {name}', { name: r.friend })}</strong>
        <strong className="txn-amount">{fmt(r.amount)}</strong>
      </div>
      {r.note && <p className="small">{r.note}</p>}
      <p className="tiny mute">{statusText(r)}</p>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <div className="request-actions">
        {r.incoming && r.status === 'requested' && (
          <>
            <button type="button" className="btn primary grow" disabled={busy} onClick={approve}>
              <Check size={18} /> {t('Approve {amount}', { amount: fmt(r.amount) })}
            </button>
            <button type="button" className="btn tonal grow" disabled={busy} onClick={decline}>
              {t('Decline')}
            </button>
          </>
        )}
        {r.incoming && r.status === 'approved' && (
          <button type="button" className="btn primary grow" disabled={busy} onClick={() => act('sent', undefined, t('Done. {name} will be asked to confirm.', { name: r.friend }))}>
            {t('I sent it')}
          </button>
        )}
        {!r.incoming && r.status === 'sent' && (
          <>
            <button
              type="button"
              className="btn primary grow"
              disabled={busy}
              onClick={async () => {
                await act('received', undefined, t('Great. It’s in Loans as money you owe {name}.', { name: r.friend }));
                hapticPattern('success');
              }}
            >
              <Check size={18} /> {t('Got it')}
            </button>
            <button type="button" className="btn tonal grow" disabled={busy} onClick={() => act('not-received', undefined, t('{name} will see it didn’t arrive.', { name: r.friend }))}>
              {t('Not received')}
            </button>
          </>
        )}
        {!r.incoming && ['requested', 'approved'].includes(r.status) && (
          <button type="button" className="btn text small" disabled={busy} onClick={() => act('cancel', undefined, t('Request cancelled.'))}>
            {t('Cancel request')}
          </button>
        )}
      </div>
      {canAttach && (
        <div className="request-proof">
          {r.hasProof && (
            <button type="button" className="btn text small" onClick={onProof}>
              {t('See screenshot')}
            </button>
          )}
          {shared ? (
            <button type="button" className="btn small tonal" disabled={busy} onClick={() => attach(takeSharedImage()!)}>
              <ImagePlus size={16} /> {t('Attach the shared screenshot')}
            </button>
          ) : (
            <button type="button" className="btn text small" disabled={busy} onClick={() => file.current?.click()}>
              <ImagePlus size={16} /> {r.hasProof ? t('Replace screenshot') : t('Attach transfer screenshot')}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function AskForm({ friend, onDone }: { friend: Friend; onDone: (sent: boolean) => void }) {
  const { user } = useApp();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseMoney(amount);
    if (v === null || v <= 0) return setErr(t('Enter an amount greater than 0.'));
    setBusy(true);
    try {
      await api('/loan-requests', 'POST', { friendId: friend.userId, amount: v, note: note.trim() });
      onDone(true);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field big label={t('Amount')}>
        <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} autoFocus />
      </Field>
      <Field icon="note" label={t('What for (optional)')}>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </Field>
      <p className="tiny mute">{t('{name} gets a notification and chooses to approve or decline. Nothing is added to Loans until they send it.', { name: friend.username })}</p>
      <FormError text={err} />
      <SaveButton label={t('Send request')} busy={busy} />
    </form>
  );
}

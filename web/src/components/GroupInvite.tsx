/**
 * 3.0.0 groups (owner only): invite with a link/code that expires in 7 days, or by exact username (the other
 * person accepts in the app). Owner's decision: both. The code is shown once; only its hash is kept.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Share2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { shareText } from '../native';
import { useFriends } from '../social';
import { shortDate } from '../state';
import { useOverlay } from './Overlays';
import { Field, FormError, SectionTitle } from './ui';

interface Invites { links: { id: number; createdAt: string; expiresAt: string; uses: number }[]; invited: { memberId: number; name: string }[] }

export function GroupInvite({ groupId, groupName, inGroup = [] }: { groupId: number; groupName: string; inGroup?: string[] }) {
  const qc = useQueryClient();
  const { toast } = useOverlay();
  const friends = useFriends().data?.friends ?? [];
  const q = useQuery({ queryKey: ['group-invites', groupId], queryFn: () => api<Invites>(`/groups/${groupId}/invites`) });
  const [fresh, setFresh] = useState<{ code: string } | null>(null);
  const [username, setUsername] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => Promise.all([qc.invalidateQueries({ queryKey: ['group-invites', groupId] }), qc.invalidateQueries({ queryKey: ['group', groupId] })]);

  const link = (code: string) => `${location.origin}/join/${code}`;
  const message = (code: string) =>
    t('Join my group "{group}" on Masrofy: {link} (or open Masrofy → More → Groups → Join with a code, and type {code}).', { group: groupName, link: link(code), code });

  const makeLink = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ code: string }>(`/groups/${groupId}/invites`, 'POST');
      setFresh(r);
      await reload();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const share = async (code: string) => {
    const r = await shareText(message(code), t('Invite to {group}', { group: groupName }));
    if (r === 'copied') toast(t('Invite copied. Paste it in a chat.'));
    if (r === 'failed') toast(t('Could not share. Copy the code instead.'));
  };
  const cancelLink = async (id: number) => {
    await api(`/groups/${groupId}/invites/${id}`, 'DELETE').catch((x: Error) => toast(x.message));
    if (fresh) setFresh(null);
    await reload();
  };
  const invite = async (e: FormEvent | null, who = username) => {
    e?.preventDefault();
    if (!who.trim()) return setErr(t('Enter their username.'));
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ name: string }>(`/groups/${groupId}/members`, 'POST', { username: who.trim() });
      setUsername('');
      toast(t('{name} is invited. They can accept in Masrofy → More → Groups.', { name: r.name }));
      await reload();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const cancelInvite = async (memberId: number) => {
    await api(`/groups/${groupId}/members/${memberId}`, 'DELETE').catch((x: Error) => toast(x.message));
    await reload();
  };

  const activeLink = q.data?.links[0] ?? null;
  return (
    <div className="form">
      {/* 3.0.0 Phase E (critique): friends first: one tap, the easiest way in */}
      {(() => {
        const taken = new Set([...inGroup, ...(q.data?.invited ?? []).map((i) => i.name)].map((n) => n.toLowerCase()));
        const pickable = friends.filter((f) => !taken.has(f.username.toLowerCase()));
        if (pickable.length === 0) return null;
        return (
          <>
            <SectionTitle>{t('Your friends')}</SectionTitle>
            <div className="list">
              {pickable.map((f) => (
                <div key={f.userId} className="list-item invite-row">
                  <span className="grow small">{f.username}</span>
                  <button type="button" className="btn small tonal" disabled={busy} onClick={() => invite(null, f.username)}>
                    {t('Invite')}
                  </button>
                </div>
              ))}
            </div>
          </>
        );
      })()}

      {/* One live link per group: a new one replaces the old (its code can't be shown again). */}
      <SectionTitle>{t('Invite link')}</SectionTitle>
      {fresh ? (
        <div className="invite-code-box">
          <span className="tiny mute">{t('Invite code')}</span>
          <strong className="invite-code" dir="ltr">
            {fresh.code}
          </strong>
          <span className="tiny mute">{t('Works for 7 days. Anyone with it can join, so share it only with the group.')}</span>
          <button type="button" className="btn primary block" onClick={() => share(fresh.code)}>
            <Share2 size={18} /> {t('Share invite')}
          </button>
        </div>
      ) : activeLink ? (
        <div className="list">
          <div className="list-item invite-row">
            <span className="grow small">
              {t('A link is active')}
              <span className="tiny mute block">
                {t('Ends {date}', { date: shortDate(activeLink.expiresAt.slice(0, 10)) })} · {t('{n} joined', { n: activeLink.uses })}
              </span>
            </span>
            <button type="button" className="btn text small" onClick={() => cancelLink(activeLink.id)}>
              {t('Cancel link')}
            </button>
          </div>
        </div>
      ) : null}
      {!fresh && (
        <>
          <button type="button" className="btn tonal block" disabled={busy} onClick={makeLink}>
            <Link2 size={18} /> {activeLink ? t('Make a new link') : t('Make an invite link')}
          </button>
          {activeLink && <p className="tiny mute">{t('For safety the code is shown only once. A new link stops the old one working.')}</p>}
        </>
      )}

      <SectionTitle>{t('Invite by username')}</SectionTitle>
      <form className="form" onSubmit={invite}>
        <Field icon="person" label={t('Their exact username')} hint={t('They get an invitation in the app and choose to join.')}>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={60} autoCapitalize="none" autoComplete="off" dir="ltr" />
        </Field>
        <button type="submit" className="btn primary block" disabled={busy}>
          {t('Invite')}
        </button>
      </form>
      <FormError text={err} />
      {(q.data?.invited ?? []).length > 0 && (
        <div className="list">
          {q.data!.invited.map((i) => (
            <div key={i.memberId} className="list-item invite-row">
              <span className="grow small">
                {i.name}
                <span className="tiny mute block">{t('Invited, not joined yet')}</span>
              </span>
              <button type="button" className="icon-btn" aria-label={t('Cancel invitation for {name}', { name: i.name })} onClick={() => cancelInvite(i.memberId)}>
                <X size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import { CalendarClock, ChevronRight, Gift, HandCoins, Landmark, LineChart, PiggyBank, Settings, ShieldCheck, Sparkles, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { useApp } from '../state';
import { useInbox } from '../social';
import { APP_VERSION } from '../version';
import { PageHeader } from '../components/ui';
import { Avatar } from '../components/Avatar';
import { usePlanned } from '../components/Planned';
import { useWishes } from '../components/Wishes';

type Item = {
  to: string;
  icon: LucideIcon;
  label: string;
  /** a short live value on the trailing side (a balance, a count, the version) */
  value?: string;
  /** what the value means, read by screen readers instead of the bare value */
  valueLabel?: string;
  /** a second line, only when it says something live */
  sub?: string;
  /** things waiting for an answer: an accent dot with the count */
  waiting?: number;
};

/** 2.0.0: the "More" tab: the screens that left the bottom bar to make room for the centre +.
 *  4.0.1 (Impeccable distill, owner chose "Grouped list"): three quiet groups of plain rows instead of nine coloured cards. */
export default function More() {
  const { totals, fmt, user, data } = useApp();
  // 4.0.0: accounts (where the money is)
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived);
  const accountTotal = accounts.reduce((s, a) => s + a.balance, 0);
  // 3.0.0: what's waiting for an answer (friend/loan requests, group invitations)
  const inbox = useInbox().data?.items ?? [];
  const groupKinds = ['group_invite', 'payment_sent', 'bill_due'];
  const waitingFriends = inbox.filter((i) => i.action && !groupKinds.includes(i.kind)).length;
  const waitingGroups = inbox.filter((i) => groupKinds.includes(i.kind)).length;
  // 3.11.0: plans not answered yet (upcoming and due)
  const plannedCount = usePlanned().data?.planned.length ?? 0;
  // 4.1.5: the wishlist ("Can I afford it?")
  const wishCount = useWishes().data?.wishes.length ?? 0;
  const waitingText = (n: number) => (n === 1 ? t('1 thing waiting for you') : t('{n} things waiting for you', { n }));

  // 4.2.0 rework: Accounts and Savings, the two places that hold money, are tiles with their totals above the lists
  const goalCount = data?.goals.length ?? 0;
  const tiles = [
    { to: '/accounts', icon: Landmark, label: t('Accounts'), value: accounts.length ? fmt(accountTotal) : null,
      sub: accounts.length ? (accounts.length === 1 ? t('1 account') : t('{n} accounts', { n: accounts.length })) : t('Add an account') },
    { to: '/savings', icon: PiggyBank, label: t('Savings'), value: fmt(totals.totalSavings),
      sub: goalCount === 1 ? t('1 goal') : t('{n} goals', { n: goalCount }) },
  ];
  const money: Item[] = [
    {
      to: '/loans',
      icon: HandCoins,
      label: t('Loans'),
      sub: totals.owedByMe > 0 || totals.owedToMe > 0
        ? t('You owe {a} · owed to you {b}', { a: fmt(totals.owedByMe), b: fmt(totals.owedToMe) })
        : undefined,
    },
    { to: '/planned', icon: CalendarClock, label: t('Planned'), value: plannedCount ? String(plannedCount) : undefined,
      valueLabel: plannedCount === 1 ? t('1 expense planned') : t('{n} expenses planned', { n: plannedCount }) },
    { to: '/wishlist', icon: Gift, label: t('Wishlist'), value: wishCount ? String(wishCount) : undefined,
      valueLabel: wishCount === 1 ? t('1 thing on your wishlist') : t('{n} things on your wishlist', { n: wishCount }) },
    { to: '/reports', icon: LineChart, label: t('Reports') },
  ];
  const people: Item[] = [
    { to: '/friends', icon: UserPlus, label: t('Friends'), waiting: waitingFriends },
    { to: '/groups', icon: Users, label: t('Groups'), waiting: waitingGroups },
  ];
  const app: Item[] = [
    { to: '/settings', icon: Settings, label: t('Settings') },
    { to: '/whats-new', icon: Sparkles, label: t("What's new"), value: APP_VERSION },
  ];
  if (user.isAdmin) app.push({ to: '/admin', icon: ShieldCheck, label: t('Admin') });

  const groups = [
    { id: 'money', title: t('Your money'), items: money },
    { id: 'people', title: t('People'), items: people },
    { id: 'app', title: t('App'), items: app },
  ];

  return (
    <div className="page">
      <PageHeader title={t('More')} />
      <div className="more-me">
        <Avatar name={user.username} url={user.avatarUrl} className="avatar more-avatar" />
        <span className="grow">
          <span className="more-me-name">{user.username}</span>
          <span className="small mute block">Masrofy {APP_VERSION}</span>
        </span>
      </div>
      <div className="more-list more-groups">
        <div className="more-tiles">
          {tiles.map(({ to, icon: Icon, label, value, sub }) => (
            <Link key={to} to={to} className="more-tile">
              <span className="more-tile-label">{label}</span>
              <Icon size={19} className="more-tile-icon" aria-hidden="true" />
              {value && <strong className="more-tile-value">{value}</strong>}
              <span className="small mute">{sub}</span>
            </Link>
          ))}
        </div>
        {groups.map((g) => (
          <section key={g.id} className="more-group" aria-labelledby={`more-${g.id}`}>
            <h2 id={`more-${g.id}`} className="more-group-title">{g.title}</h2>
            <nav className="more-rows" aria-labelledby={`more-${g.id}`}>
              {g.items.map(({ to, icon: Icon, label, value, valueLabel, sub, waiting }) => (
                <Link key={to} to={to} className="more-row">
                  <Icon size={20} className="more-row-icon" aria-hidden="true" />
                  <span className="grow more-row-text">
                    <span className="more-row-label">{label}</span>
                    {sub && <span className="small mute block">{sub}</span>}
                  </span>
                  {value && (
                    <span className="more-row-value">
                      <span aria-hidden={valueLabel ? true : undefined}>{value}</span>
                      {valueLabel && <span className="sr-only">{valueLabel}</span>}
                    </span>
                  )}
                  {!!waiting && (
                    <span className="more-row-count">
                      <span aria-hidden="true">{waiting}</span>
                      <span className="sr-only">{waitingText(waiting)}</span>
                    </span>
                  )}
                  <ChevronRight size={18} className="flip-rtl mute" aria-hidden="true" />
                </Link>
              ))}
            </nav>
          </section>
        ))}
      </div>
    </div>
  );
}

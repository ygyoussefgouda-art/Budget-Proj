import { CalendarClock, ShoppingBag, LineChart, Scale, Settings, ShieldCheck, Sparkles, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { useApp } from '../state';
import { useInbox } from '../social';
import { APP_VERSION } from '../version';
import { Avatar } from '../components/Avatar';
import { GoalTank } from '../components/GoalTank';
import { usePlanned } from '../components/Planned';
import { useWishes } from '../components/Wishes';

type Place = {
  to: string;
  icon: LucideIcon;
  label: string;
  /** a second line, only when it says something live */
  sub?: string;
  /** a quiet number by the icon, and what it means for screen readers */
  count?: number;
  countLabel?: string;
  /** the number is waiting for an answer: it stands out */
  waiting?: boolean;
};

/**
 * 2.0.0: the "More" tab: the screens that left the bottom bar to make room for the centre +.
 * 6.0.0 (owner's pick): the two places that hold money are tanks of Home's water, everything else is an icon in a grid.
 */
export default function More() {
  const { totals, fmt, user, data, summary } = useApp();
  // 4.0.0: accounts (where the money is)
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived);
  const accountTotal = accounts.reduce((s, a) => s + a.balance, 0);
  // 3.0.0: what's waiting for an answer (friend/loan requests, group invitations)
  const inbox = useInbox().data?.items ?? [];
  const groupKinds = ['group_invite', 'payment_sent', 'bill_due'];
  const waitingFriends = inbox.filter((i) => i.action && !groupKinds.includes(i.kind)).length;
  const waitingGroups = inbox.filter((i) => groupKinds.includes(i.kind)).length;
  // 3.11.0: plans not answered yet (upcoming and due)
  const planned = usePlanned().data?.planned.length ?? 0;
  // What is saved for later under "Can I afford it?" (/wishlist)
  const wishes = useWishes().data?.wishes.length ?? 0;
  const waitingText = (n: number) => (n === 1 ? t('1 thing waiting for you') : t('{n} things waiting for you', { n }));

  const goals = data?.goals ?? [];
  const target = goals.reduce((s, g) => s + g.target, 0);
  const saved = target > 0 ? Math.max(0, Math.min(1, totals.totalSavings / target)) : 0;
  const income = summary?.income ?? 0;
  const tanks = [
    {
      to: '/accounts',
      label: t('Accounts'),
      value: accounts.length ? fmt(accountTotal) : null,
      sub: accounts.length === 0 ? t('Add an account') : accounts.length === 1 ? t('1 account') : t('{n} accounts', { n: accounts.length }),
      // The same level as the water on Home: the share of the month's income still there
      level: accountTotal <= 0 ? 0 : income > 0 ? (summary?.moneyLeft ?? 0) / income : 1,
    },
    {
      to: '/savings',
      label: t('Savings'),
      value: fmt(totals.totalSavings),
      sub: goals.length === 1 && target > 0
        ? t('{pct}% of {name}', { pct: Math.round(saved * 100), name: goals[0].name })
        : goals.length === 1 ? t('1 goal') : t('{n} goals', { n: goals.length }),
      level: saved,
    },
  ];

  const places: Place[] = [
    {
      to: '/loans',
      icon: Scale,
      label: t('Loans'),
      sub: totals.owedByMe > 0 ? t('You owe {amount}', { amount: fmt(totals.owedByMe) }) : totals.owedToMe > 0 ? t('Owed to you: {amount}', { amount: fmt(totals.owedToMe) }) : undefined,
    },
    { to: '/planned', icon: CalendarClock, label: t('Planned'), count: planned,
      countLabel: planned === 1 ? t('1 expense planned') : t('{n} expenses planned', { n: planned }) },
    { to: '/wishlist', icon: ShoppingBag, label: t('Can I afford it?'), count: wishes,
      countLabel: wishes === 1 ? t('1 thing saved for later') : t('{n} things saved for later', { n: wishes }) },
    { to: '/reports', icon: LineChart, label: t('Reports') },
    { to: '/friends', icon: UserPlus, label: t('Friends'), count: waitingFriends, countLabel: waitingText(waitingFriends), waiting: true },
    { to: '/groups', icon: Users, label: t('Groups'), count: waitingGroups, countLabel: waitingText(waitingGroups), waiting: true },
    { to: '/settings', icon: Settings, label: t('Settings') },
    { to: '/whats-new', icon: Sparkles, label: t("What's new") },
  ];
  if (user.isAdmin) places.push({ to: '/admin', icon: ShieldCheck, label: t('Admin') });

  return (
    <div className="page">
      <h1 className="sr-only">{t('More')}</h1>
      <div className="more-me">
        <Avatar name={user.username} url={user.avatarUrl} className="avatar more-avatar" />
        <span className="grow">
          <span className="more-me-name">{user.username}</span>
          <span className="small mute block">Masrofy {APP_VERSION}</span>
        </span>
      </div>
      <div className="more-list">
        <div className="more-tiles tanks">
          {tanks.map(({ to, label, value, sub, level }) => (
            <Link key={to} to={to} className="tank more-tile">
              <span className="tank-text">
                <span className="row-name"><strong>{label}</strong></span>
                {value && <strong className="tank-main">{value}</strong>}
                <span className="tank-sub">{sub}</span>
              </span>
              <span className="tank-glass"><GoalTank progress={level} /></span>
            </Link>
          ))}
        </div>
        <nav className="places" aria-label={t('More')}>
          {places.map(({ to, icon: Icon, label, sub, count, countLabel, waiting }) => (
            <Link key={to} to={to} className="place">
              <span className="place-label">{label}</span>
              <Icon size={25} strokeWidth={1.8} aria-hidden="true" />
              {!!count && (
                <span className={`place-count ${waiting ? 'is-waiting' : ''}`}>
                  <span aria-hidden="true">{count}</span>
                  <span className="sr-only">{countLabel}</span>
                </span>
              )}
              {sub && <span className="place-sub">{sub}</span>}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

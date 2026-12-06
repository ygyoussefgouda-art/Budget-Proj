import { CalendarClock, ChevronRight, HandCoins, Landmark, LineChart, PiggyBank, Settings, ShieldCheck, Sparkles, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { useApp } from '../state';
import { useInbox } from '../social';
import { APP_VERSION } from '../version';
import { PageHeader } from '../components/ui';
import { usePlanned } from '../components/Planned';

/** 2.0.0: the "More" tab: the screens that left the bottom bar to make room for the centre +. */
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
  const waitingText = (n: number) => (n === 1 ? t('1 thing waiting for you') : t('{n} things waiting for you', { n }));
  const items: { to: string; icon: LucideIcon; label: string; sub: string; tone: string }[] = [
    {
      to: '/accounts',
      icon: Landmark,
      label: t('Accounts'),
      sub: accounts.length ? t('{amount} in your accounts', { amount: fmt(accountTotal) }) : t('Cash, bank, wallet: how much is in each'),
      tone: 'mint',
    },
    { to: '/savings', icon: PiggyBank, label: t('Savings'), sub: t('{amount} saved in your goals', { amount: fmt(totals.totalSavings) }), tone: 'sky' },
    {
      to: '/loans',
      icon: HandCoins,
      label: t('Loans'),
      sub: totals.owedByMe > 0 || totals.owedToMe > 0
        ? t('You owe {a} · owed to you {b}', { a: fmt(totals.owedByMe), b: fmt(totals.owedToMe) })
        : t('Money you borrowed or lent'),
      tone: 'lavender',
    },
    { to: '/friends', icon: UserPlus, label: t('Friends'), sub: waitingFriends ? waitingText(waitingFriends) : t('Share loans, ask for one'), tone: 'coral' },
    { to: '/groups', icon: Users, label: t('Groups'), sub: waitingGroups ? waitingText(waitingGroups) : t('Share costs with friends'), tone: 'pink' },
    {
      to: '/planned',
      icon: CalendarClock,
      label: t('Planned'),
      sub: plannedCount === 1 ? t('1 expense planned') : plannedCount > 1 ? t('{n} expenses planned', { n: plannedCount }) : t('Expenses for a later day'),
      tone: 'sky',
    },
    { to: '/reports', icon: LineChart, label: t('Reports'), sub: t('Compare with last month, see your year'), tone: 'mint' },
    { to: '/settings', icon: Settings, label: t('Settings'), sub: t('Account, language, theme, backups'), tone: 'sand' },
    { to: '/whats-new', icon: Sparkles, label: t("What's new"), sub: t('Version {v}', { v: APP_VERSION }), tone: 'mint' },
  ];
  if (user.isAdmin) items.push({ to: '/admin', icon: ShieldCheck, label: t('Admin'), sub: t('Manage accounts, sign-ups and password resets.'), tone: 'coral' });
  return (
    <div className="page">
      <PageHeader title={t('More')} />
      <nav className="more-list" aria-label={t('More')}>
        {items.map(({ to, icon: Icon, label, sub, tone }) => (
          <Link key={to} to={to} className="more-item">
            <span className={`more-icon tone-${tone}`} aria-hidden="true">
              <Icon size={22} />
            </span>
            <span className="grow">
              <strong className="block">{label}</strong>
              <span className="small mute">{sub}</span>
            </span>
            <ChevronRight size={18} className="flip-rtl mute" aria-hidden="true" />
          </Link>
        ))}
      </nav>
    </div>
  );
}

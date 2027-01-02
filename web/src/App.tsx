import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Home, LayoutGrid, PieChart, Plus, Receipt } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import PullToRefresh from './components/PullToRefresh';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api, ApiError } from './api';
import { AccountSetup } from './components/AccountSetup';
import { AppLock } from './components/AppLock';
import OfflineApp from './components/OfflineApp';
import Splash, { SplashExit } from './components/Splash';
import { OfflineBar, OfflineProvider, useOffline } from './components/OfflineQueue';
import Tutorial from './components/Tutorial';
import { Moments } from './components/Moments';
import { AddExpenseProvider, useAddExpense } from './components/AddExpense';
import { useReminders } from './notify';
import { usePageEnter } from './motion';
import { usePaydayNote } from './components/Payday';
import { usePlannedNotes } from './components/Planned';
import { useForecast } from './components/Forecast';
import { useInboxNotices } from './inboxNotify';
import { FirstRunPermissions } from './pages/Permissions';
import { budgetAlerts, dailyAllowance, periodRange } from './domain/calc';
import { useSeenAlerts } from './alertsSeen';
import { fmtMoney } from './domain/money';
import { readLock } from './pin';
import { sendWidget, useWidgetAmounts, widgetText } from './widget';
import Budget from './pages/Budget';
import Dashboard from './pages/Dashboard';
import Expenses from './pages/Expenses';
import More from './pages/More';
import Login from './pages/Login';
import WhatsNewPage, { WhatsNewOnUpdate } from './components/WhatsNew';
// Pages opened less often load on first use, so the phone reads less code at start-up. sw.js stores every built
// file at install, so they still open offline.
const Admin = lazy(() => import('./pages/Admin'));
const Loans = lazy(() => import('./pages/Loans'));
const Reports = lazy(() => import('./pages/Reports'));
const Savings = lazy(() => import('./pages/Savings'));
const GoalDetail = lazy(() => import('./pages/Savings').then((m) => ({ default: m.GoalDetail })));
const Groups = lazy(() => import('./pages/Groups'));
const JoinGroup = lazy(() => import('./pages/Groups').then((m) => ({ default: m.JoinGroup })));
const GroupDetail = lazy(() => import('./pages/GroupDetail'));
const Friends = lazy(() => import('./pages/Friends'));
const Planned = lazy(() => import('./pages/Planned'));
const Afford = lazy(() => import('./pages/Afford'));
const Settings = lazy(() => import('./pages/Settings'));
const Accounts = lazy(() => import('./pages/Accounts'));
const AccountDetail = lazy(() => import('./pages/Accounts').then((m) => ({ default: m.AccountDetail })));
const Import = lazy(() => import('./pages/Import'));
import { t, useI18n } from './i18n';
import { clearKit, isNetworkError, readKit, saveKit } from './offline';
import { clearOfflineCache, readCacheOwner, writeCacheOwner } from './persist';
import { AppStateProvider, thisMonth, todayIso, useApp, type User } from './state';
import { applyLook } from './theme';
import { setAppIcon } from './native';
import { useQuickNoteSync } from './quickAdd';
import type { DueItem } from './domain/calc';

const NO_DUE: DueItem[] = [];

export default function App() {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api<{ user: User }>('/auth/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: Infinity,
    // Always ask the server once on start: a saved offline copy must never stand in for a real session.
    // (Offline, the check fails and the app shows the saved copy read-only.)
    refetchOnMount: 'always',
    retry: false,
  });

  // 2.3.0 (security): the offline copy belongs to one account. Signed out, or someone else signed in on
  // this phone: drop it before anything is shown, so nobody ever sees another account's budget.
  const qc = useQueryClient();
  const uid = me.data === undefined ? undefined : (me.data?.user.id ?? null);
  const checked = useRef<number | null | undefined>(undefined);
  if (uid !== undefined && checked.current !== uid) {
    checked.current = uid;
    if (readCacheOwner() !== uid) {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      void clearOfflineCache();
      if (uid === null) void clearKit();
      writeCacheOwner(uid);
    }
  }

  // The theme lives on the account, so every device follows it once signed in (3.4.0: it replaced the accent).
  const look = me.data?.user.theme;
  useEffect(() => {
    if (!look) return;
    applyLook(look);
    setAppIcon(look); // 3.5.0: the Android launcher icon follows the theme
  }, [look]);

  if (me.isLoading) return <Splash />;
  // Offline with a saved copy: show the app from it (read-only), not the offline entry screen.
  if (me.isError && !me.data) {
    // Opened with no connection: still let the user log expenses (they sync later).
    const kit = isNetworkError(me.error) ? readKit() : null;
    if (kit)
      return (
        <AppLock userId={kit.user.id}>
          <OfflineApp kit={kit} retry={() => void me.refetch()} />
        </AppLock>
      );
    return <Splash text={(me.error as Error).message} retry={() => me.refetch()} />;
  }
  if (!me.data) return <Login />;

  return (
    <AppStateProvider user={me.data.user}>
      <OfflineLayer>
        <AppLock userId={me.data.user.id}>
          <Shell />
        </AppLock>
      </OfflineLayer>
    </AppStateProvider>
  );
}

/** Offline expense queue for the signed-in user; keeps the small offline kit up to date. */
function OfflineLayer({ children }: { children: ReactNode }) {
  const { user, data, refresh } = useApp();
  const categories = data?.categories;
  useEffect(() => {
    if (categories) saveKit({ user, categories: categories.map((c) => ({ id: c.id, name: c.name })) });
  }, [user, categories]);
  return (
    <OfflineProvider userId={user.id} onSynced={refresh}>
      {children}
    </OfflineProvider>
  );
}

/** Every new screen (tab, goal, settings...) opens at the top instead of where the last one was scrolled. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function Shell() {
  const { data, error, loading, summary, refresh, updatedAt, user, month, catName, fresh, fetching } = useApp();
  const online = useOffline()?.online !== false;
  const qc = useQueryClient();
  // Pull to refresh: this month, every list on screen and the account itself.
  const reloadAll = useCallback(() => Promise.all([refresh(), qc.invalidateQueries()]), [refresh, qc]);
  // Badge on the Budget tab: categories at 80%+ of their budget (red when one is at 100% or over).
  const alerts = useMemo(() => (summary ? budgetAlerts(summary.rows) : []), [summary]);
  // This budget month's numbers (null while looking at another month): month-end summary + widget.
  const current = month === thisMonth(user.monthStartDay || 1);
  // 3.0.0: the forecast behind the weekly "running short" note (null when the forecast line is hidden).
  const fc = useForecast();
  const fcShow = !!fc?.f.show;
  const fcLeft = fc?.f.projectedLeft ?? 0;
  const fcRunOut = fc?.f.runOut ?? null;
  const monthEnd = useMemo(
    () =>
      current && summary
        ? {
            month,
            from: periodRange(month, user.monthStartDay || 1).from,
            last: periodRange(month, user.monthStartDay || 1).last,
            locked: !!readLock(user.id),
            spent: summary.spending,
            saved: summary.netSaved,
            left: summary.moneyLeft,
            fmt: (m: number) => fmtMoney(m, user.currency),
            outlook: fcShow ? { projectedLeft: fcLeft, runOut: fcRunOut } : null,
          }
        : undefined,
    [current, summary, month, user.monthStartDay, user.currency, fcShow, fcLeft, fcRunOut],
  );
  // Android app: the same alerts (and due recurring expenses) as notifications on the phone.
  useReminders(user.id, alerts, data?.recurringDue ?? NO_DUE, month, catName, monthEnd);
  // 3.11.0: a note on the morning of each planned expense (Android app).
  usePlannedNotes();
  usePaydayNote();
  // 5.6.0: the optional "Add expense" notification comes back on each start, in the app's language.
  useQuickNoteSync(useI18n().lang);
  // 3.1.0: Settings → "Show amounts on widgets" (off = the widgets look as they do with App lock on).
  const widgetAmounts = useWidgetAmounts(user.id);
  const income = summary?.income ?? 0;
  useEffect(() => {
    if (!monthEnd) return;
    const a = dailyAllowance(monthEnd.left, todayIso(), month, user.monthStartDay || 1, user.spendDays);
    sendWidget(
      widgetText(
        a ? { ...a, left: monthEnd.left, income, projectedLeft: monthEnd.outlook?.projectedLeft ?? null, fmt: monthEnd.fmt } : null,
        monthEnd.locked || !widgetAmounts,
      ),
    );
  }, [monthEnd, month, income, widgetAmounts, user.id, user.monthStartDay, user.spendDays]);
  // 2.2.1: only alerts not read yet (tapped, marked as read, or seen on the Budget tab) count on the badge.
  const { isSeen } = useSeenAlerts(user.id, month);
  const unread = alerts.filter((a) => !isSeen(a));
  const navRef = useTabGlider();
  const mainRef = useRef<HTMLElement>(null);
  usePageEnter(mainRef); // 3.12.0: a new page fades in with a short rise
  const alertBadge = unread.length ? { n: unread.length, red: unread.some((a) => a.level !== 'warn') } : undefined;
  // 3.0.0: friend requests, loan requests and group invitations (checked about once a minute while open).
  const inboxFmt = useCallback((m: number) => fmtMoney(m, user.currency), [user.currency]);
  const { waiting } = useInboxNotices(user.id, inboxFmt, !!readLock(user.id));
  // 5.7.1: accounts are required. Only the server's own answer counts (the saved copy may be from before one was added on
  // another phone), so ask it when the copy has none. With no connection the app stays open: expenses can still be logged.
  const noAccount = online && !!data?.accounts && !data.accounts.some((a) => !a.archived);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!noAccount || fresh || fetching || asked) return;
    setAsked(true);
    void refresh();
  }, [noAccount, fresh, fetching, asked, refresh]);
  if (loading && !data) return <Splash />;
  if (error && !data) {
    // Nothing saved for this month (it began while offline): expenses can still be logged.
    const kit = isNetworkError(error) ? readKit() : null;
    return kit ? <><SplashExit /><OfflineApp kit={kit} retry={() => void refresh()} /></> : <Splash text={error.message} retry={() => void refresh()} />;
  }
  if (noAccount && fresh)
    return (
      <>
        <SplashExit />
        <AccountSetup />
      </>
    );
  if (noAccount && (fetching || !asked)) return <Splash />;
  return (
    <AddExpenseProvider>
    <div className="shell">
      <ScrollToTop />
      <SplashExit />
      <PullToRefresh onRefresh={reloadAll} />
      <OfflineBar updatedAt={updatedAt} unreachable={isNetworkError(error)} />
      <main className="content enter" ref={mainRef}>
        <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/budget" element={<Budget />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/loans" element={<Loans />} />
          <Route path="/savings" element={<Savings />} />
          <Route path="/savings/:id" element={<GoalDetail />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/groups/:id" element={<GroupDetail />} />
          <Route path="/join/:code" element={<JoinGroup />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/whats-new" element={<WhatsNewPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/:section" element={<Settings />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/planned" element={<Planned />} />
          <Route path="/wishlist" element={<Afford />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/accounts/:id" element={<AccountDetail />} />
              <Route path="/import" element={<Import />} />
          <Route path="/more" element={<More />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </main>
      <Tutorial />
      <FirstRunPermissions userId={user.id} />
      <Moments />
      <WhatsNewOnUpdate />
      <nav className="bottom-nav" aria-label={t('Main')} ref={navRef}>
        {/* 2.0.0: four tabs around a centre + (quick add from anywhere); Savings, Loans, Reports and Settings live under More */}
        <span className="tab-glider" aria-hidden="true" />

        <Tab to="/" icon={Home} label={t('Home')} end />
        <Tab to="/expenses" icon={Receipt} label={t('Expenses')} />
        <CenterAdd />
        <Tab to="/budget" icon={PieChart} label={t('Budget')} badge={alertBadge} />
        <Tab
          to="/more"
          icon={LayoutGrid}
          label={t('More')}
          also={MORE_PATHS}
          badge={waiting ? { n: waiting, red: false } : undefined}
          badgeText={(n) => (n === 1 ? t('1 thing waiting for you') : t('{n} things waiting for you', { n }))}
        />
      </nav>
    </div>
    </AddExpenseProvider>
  );
}

/** Pages reached from More: the More tab stays highlighted on them. */
const MORE_PATHS = ['/savings', '/loans', '/reports', '/settings', '/admin', '/groups', '/friends', '/join', '/whats-new', '/planned', '/accounts', '/wishlist', '/import'];

/**
 * Owner: "polish the tabs and make it look smoother" (sliding highlight). One highlight in the bar glides to the
 * active tab's icon instead of each tab lighting up on its own. Measured from the real tab, so it follows RTL,
 * rotation, font loading and the language switch. No active tab (e.g. a page outside the bar): it fades out.
 */
function useTabGlider() {
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const nav = navRef.current;
    const glider = nav?.querySelector<HTMLElement>('.tab-glider');
    if (!nav || !glider) return;
    const place = () => {
      const icon = nav.querySelector<HTMLElement>('.tab.active .tab-icon');
      if (!icon) return nav.classList.remove('has-glider');
      const n = nav.getBoundingClientRect();
      const r = icon.getBoundingClientRect();
      glider.style.width = `${r.width}px`;
      glider.style.height = `${r.height}px`;
      // Positioned from inside the bar's border (its 1px top line), not its outer edge.
      glider.style.transform = `translate(${r.left - n.left - nav.clientLeft}px, ${r.top - n.top - nav.clientTop}px)`;
      nav.classList.add('has-glider');
      // The first placement jumps into position; only later moves glide.
      if (!nav.classList.contains('glide')) requestAnimationFrame(() => nav.classList.add('glide'));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [pathname]);
  return navRef;
}

/** The raised + in the middle of the bar: add an expense from any tab, right where you are (2.4.0). */
function CenterAdd() {
  const add = useAddExpense();
  return (
    <button type="button" className="tab-add" aria-label={t('New expense')} title={t('New expense')} onClick={add}>
      <Plus size={26} aria-hidden="true" />
    </button>
  );
}

function Tab({
  to,
  icon: Icon,
  label,
  end,
  badge,
  also,
  badgeText = (n) => (n === 1 ? t('1 budget alert') : t('{n} budget alerts', { n })),
}: {
  to: string;
  icon: typeof Home;
  label: string;
  end?: boolean;
  badge?: { n: number; red: boolean };
  also?: string[];
  badgeText?: (n: number) => string;
}) {
  const { pathname } = useLocation();
  const extra = also?.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ?? false;
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => `tab ${isActive || extra ? 'active' : ''}`}
      aria-label={badge ? `${label}, ${badgeText(badge.n)}` : undefined}
    >
      <span className="tab-icon">
        <Icon size={22} />
        {badge && (
          <span className={`nav-badge ${badge.red ? '' : 'is-amber'}`} aria-hidden="true">
            {badge.n}
          </span>
        )}
      </span>
      <span>{label}</span>
    </NavLink>
  );
}

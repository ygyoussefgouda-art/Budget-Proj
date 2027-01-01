import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CalendarDays, Camera, Check, ChevronDown, CopyPlus, Download, FileText, FolderInput, Image as ImageIcon, ListChecks, Paperclip, Plus, Repeat, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, receiptUrl, saveWithConfirm, uploadReceipt } from '../api';
import { Sheet, SheetSide, useOverlay } from '../components/Overlays';
import { SwipeRow } from '../components/SwipeRow';
import { ExportLinks } from '../components/ExportLinks';
import { QueuedList, useOffline } from '../components/OfflineQueue';
import { DueList, RecurringManager, useRepeatSuggestions } from '../components/Recurring';
import { dayAfter, PlannedDue, plannedKey, planToCalendar } from '../components/Planned';
import { useUndoDelete } from '../components/useUndoDelete';
import { useListMotion, useSettle } from '../motion';
import { MonthBar } from '../components/rows';
import { AccountPicker, defaultAccountId, rememberAccount, useAccountName, useAccounts } from '../components/AccountPicker';
import {
  AddButton,
  COLORS,
  DeleteButton,
  Empty,
  Field, FieldIcon,
  FormError,
  HeroMoney,
  MoneyInput,
  SaveButton,
  SectionTitle,
  Segmented,
} from '../components/ui';
import { convert, inMonth, mostUsedCategory, parseTags, periodRange, splitShares, type Expense, type PlannedItem } from '../domain/calc';
import { canAddToCalendar, haptic, hapticPattern, isNative, nativeReceiptPhoto } from '../native';
import { CatMark, CategoryIcon } from '../components/CategoryIcon';
import { DayMark, dayLabel, groupByDay, manyMonths, yesterdayIso } from '../components/Ledger';
import { LeftStrip } from '../components/LeftStrip';
import { Unfold } from '../components/Unfold';
import { WeekGlasses } from '../components/WeekGlasses';
import { fmtMoney, parseMoney, parseRate, plain } from '../domain/money';
import { parseQuickEntry } from '../domain/quickEntry';
import { t } from '../i18n';
import { isNetworkError } from '../offline';
import { prepareReceipt, RECEIPT_ACCEPT } from '../receipt';
import { CURRENCIES, defaultDate, fmtTime, monthLabel, nowTime, shortDate, thisMonth, todayIso, useApp, type User } from '../state';
import { useFriends } from '../social';

type Scope = 'month' | 'all' | 'range';

interface Filters { scope: Scope; from: string; to: string; search: string; catId: number | null; tag: string | null }
/**
 * Filters survive leaving the tab and coming back while the app stays open. Kept per account and in
 * memory only: nothing is saved on the phone, and they are gone once the app is closed.
 */
const rememberedFilters = new Map<number, Filters>();

/**
 * 2.1.0: the expense date as Today / Yesterday / another day. The phone's own date picker opens from the
 * third chip, and the chosen day is shown the app's way ("22 Nov"), never as 11/22/2026.
 */
export function DateChips({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const today = todayIso();
  const yd = yesterdayIso();
  const other = value !== today && value !== yd;
  return (
    <div className="field">
      <span className="field-label"><FieldIcon name="calendar" /><span>{t('Date')}</span></span>
      <div className="chips wrap date-chips">
        <button type="button" className={`chip ${value === today ? 'on' : ''}`} aria-pressed={value === today} onClick={() => onChange(today)}>
          {t('Today')}
        </button>
        <button type="button" className={`chip ${value === yd ? 'on' : ''}`} aria-pressed={value === yd} onClick={() => onChange(yd)}>
          {t('Yesterday')}
        </button>
        <label className={`chip date-pick ${other ? 'on' : ''}`}>
          <CalendarDays size={16} aria-hidden="true" />
          <span>{other && value ? shortDate(value) : t('Another day')}</span>
          <input
            type="date"
            className="date-overlay"
            aria-label={t('Date')}
            value={value}
            onChange={(e) => e.target.value && onChange(e.target.value)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                /* older browsers open it themselves */
              }
            }}
            required
          />
        </label>
      </div>
    </div>
  );
}

export default function Expenses() {
  const { data, fmt, month, startDay, user } = useApp();
  const accountName = useAccountName();
  const undoDelete = useUndoDelete();
  const saved = rememberedFilters.get(user.id);
  // Home's "Upcoming payments → See all" opens /expenses?recurring=1: the recurring list straight away.
  // 2.2.0: a budget alert opens /expenses?cat=<id>: this month's expenses in that category, nothing else filtered.
  const [urlParams, setUrlParams] = useSearchParams();
  const urlCat = Number(urlParams.get('cat')) || null;
  const [recurringOpen, setRecurringOpen] = useState(() => urlParams.get('recurring') === '1');
  // 4.1.5: a dot on Recurring when a payment looks like it repeats
  const repeatList = useRepeatSuggestions().data?.suggestions ?? [];
  const repeats = repeatList.length;
  const [scope, setScope] = useState<Scope>(urlCat ? 'month' : (saved?.scope ?? 'month'));
  const [from, setFrom] = useState(urlCat ? '' : (saved?.from ?? ''));
  const [to, setTo] = useState(urlCat ? '' : (saved?.to ?? ''));
  const [search, setSearch] = useState(urlCat ? '' : (saved?.search ?? ''));
  const [q, setQ] = useState(urlCat ? '' : (saved?.search ?? '').trim());
  const [catId, setCatId] = useState<number | null>(urlCat ?? saved?.catId ?? null);
  const [tag, setTag] = useState<string | null>(urlCat ? null : (saved?.tag ?? null));
  // 6.0.0: the search field and the filters wait behind their icons, so the list starts high. Open when they are in use.
  const [searchOpen, setSearchOpen] = useState<'saved' | 'tapped' | null>(search ? 'saved' : null);
  const [filtersOpen, setFiltersOpen] = useState(scope !== 'month' || catId !== null || tag !== null);
  // Also when the page is already open (the links work from anywhere), then the address is tidied up.
  useEffect(() => {
    if (urlParams.get('recurring') === '1') setRecurringOpen(true);
    const c = Number(urlParams.get('cat')) || null;
    if (c) {
      setScope('month');
      setFrom('');
      setTo('');
      setSearch('');
      setQ('');
      setTag(null);
      setCatId(c);
      setDay(null);
      setFiltersOpen(true);
    }
    if (urlParams.has('recurring') || urlParams.has('cat')) setUrlParams({}, { replace: true });
  }, [urlParams, setUrlParams]);
  const [exportOpen, setExportOpen] = useState(false);
  // 6.0.0: one day of the seven glasses, tapped. Another month or scope starts without it.
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => setDay(null), [month, scope]);
  const tags = useQuery({ queryKey: ['tags'], queryFn: () => api<{ tag: string; count: number }[]>('/tags'), staleTime: 60_000 });
  const [form, setForm] = useState<{ edit?: Expense; copy?: Expense } | null>(null);
  const [viewing, setViewing] = useState<Expense | null>(null);
  // 4.2.0: select several (long-press a row, or "Select"), then move them to one category or delete them
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const bulk = useBulkActions();

  useEffect(() => {
    rememberedFilters.set(user.id, { scope, from, to, search, catId, tag });
  }, [user.id, scope, from, to, search, catId, tag]);
  const filtered = scope !== 'month' || !!search || catId !== null || tag !== null;
  const clearFilters = () => {
    setScope('month');
    setFrom('');
    setTo('');
    setSearch('');
    setCatId(null);
    setTag(null);
    setDay(null);
    setSearchOpen(null);
  };

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const params = new URLSearchParams({ limit: '300' });
  const period = periodRange(month, startDay);
  const today = todayIso();
  if (day) {
    params.set('from', day);
    params.set('to', day);
  } else if (scope === 'month') {
    params.set('from', period.from);
    params.set('to', period.last);
  } else if (scope === 'range') {
    if (from) params.set('from', from);
    if (to) params.set('to', to);
  }
  if (q) params.set('q', q);
  if (catId) params.set('categoryId', String(catId));
  if (tag) params.set('tag', tag);
  const what = new URLSearchParams();
  for (const k of ['q', 'categoryId', 'tag']) if (params.has(k)) what.set(k, params.get(k)!);
  // The week the glasses show: up to today, or the end of an earlier month. A month to come has none.
  const weekEnd = scope !== 'month' || today < period.from ? null : today < period.last ? today : period.last;
  const heading = day ? t('Spent on {date}', { date: shortDate(day) }) : scope === 'month' ? t('Spent in {month}', { month: monthLabel(month) }) : t('Total for this filter');

  const list = useQuery({
    queryKey: ['expenses', params.toString()],
    queryFn: () => api<{ items: Expense[]; count: number; total: number }>(`/expenses?${params}`),
    placeholderData: (p) => p,
  });

  // Deletes at once (receipt included); the toast offers Undo for a few seconds.
  const del = (e: Expense) => undoDelete(`/expenses/${e.id}`);

  const items = list.data?.items ?? [];
  const count = list.data?.count ?? 0;
  const months = manyMonths(items);
  const selecting = picked !== null;
  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p ?? []);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  // Only rows still on screen count (a filter may have changed since they were picked).
  const pickedIds = items.filter((e) => picked?.has(e.id)).map((e) => e.id);
  const allPicked = items.length > 0 && pickedIds.length === items.length;
  // A new filter is a different list: start again.
  const paramsKey = params.toString();
  useEffect(() => setPicked(null), [paramsKey]);
  useEffect(() => {
    if (!selecting) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !moveOpen && setPicked(null);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [selecting, moveOpen]);
  // 3.12.0: a new expense slides in, a deleted one folds away. A new filter (or the old list still shown
  // while the new one loads) is a different list, so it just appears.
  const listRef = useRef<HTMLDivElement>(null);
  useListMotion(listRef, `${params}${list.isPlaceholderData ? '~' : ''}`);
  useSettle(listRef, list.data && !list.isPlaceholderData ? (day ?? 'month') : undefined);

  return (
    <div className="page">
      <header className="page-header home-head">
        {scope === 'month' ? (
          <>
            <h1 className="sr-only">{t('Expenses')}</h1>
            <MonthBar />
          </>
        ) : (
          <h1>{t('Expenses')}</h1>
        )}
        <div className="head-icons">
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Search')}
            title={t('Search')}
            aria-expanded={searchOpen !== null}
            onClick={() => {
              setSearch('');
              setSearchOpen(searchOpen ? null : 'tapped');
            }}
          >
            <Search size={22} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" aria-label={t('Filters')} title={t('Filters')} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={22} aria-hidden="true" />
            {(scope !== 'month' || catId !== null || tag !== null) && <span className="head-dot" aria-hidden="true" />}
          </button>
          <button type="button" className="icon-btn" aria-label={t('Recurring expenses')} title={t('Recurring expenses')} onClick={() => setRecurringOpen(true)}>
            <Repeat size={22} aria-hidden="true" />
            {repeats > 0 && <span className="head-dot" aria-hidden="true" />}
          </button>
        </div>
      </header>

      <Unfold open={searchOpen !== null}>
        <div className="search">
          <Search size={18} className="mute" aria-hidden="true" />
          <input
            className="input bare"
            placeholder={t('Search description, category or tag')}
            value={search}
            autoFocus={searchOpen === 'tapped'}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t('Search expenses')}
          />
          {search && (
            <button className="icon-btn small" aria-label={t('Clear search')} onClick={() => setSearch('')}>
              <X size={16} />
            </button>
          )}
        </div>
      </Unfold>

      <Unfold open={filtersOpen}>
      <div className="filters">
      <div className="chips">
        {filtered && (
          <button type="button" className="chip clear-chip" onClick={clearFilters}>
            <X size={16} /> {t('Clear filters')}
          </button>
        )}
        <Chip on={scope === 'month'} onClick={() => setScope('month')}>{t('This month')}</Chip>
        <Chip on={scope === 'all'} onClick={() => setScope('all')}>{t('All time')}</Chip>
        <Chip on={scope === 'range'} onClick={() => setScope('range')}>{t('Date range')}</Chip>
      </div>
      {scope === 'range' && (
        <div className="grid2">
          <Field icon="calendar" label={t('From')}>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field icon="calendar" label={t('To')}>
            <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
      )}
      <div className="chips">
        <Chip on={catId === null} onClick={() => setCatId(null)}>{t('All categories')}</Chip>
        {data?.categories.map((c) => (
          <Chip key={c.id} on={catId === c.id} onClick={() => setCatId(c.id)}>
            {c.name}
          </Chip>
        ))}
      </div>
      {(tags.data?.length ?? 0) > 0 && (
        <div className="chips" role="group" aria-label={t('Tags')}>
          <Chip on={tag === null} onClick={() => setTag(null)}>{t('All tags')}</Chip>
          {tags.data!.slice(0, 20).map((x) => (
            <Chip key={x.tag} on={tag === x.tag} onClick={() => setTag(tag === x.tag ? null : x.tag)}>
              <bdi>#{x.tag}</bdi>
            </Chip>
          ))}
        </div>
      )}
      </div>
      </Unfold>

      {/* 4.2.0 rework: the total sits on the page like Home's number, not in a box */}
      <section className="exp-sum" aria-label={heading}>
        <div className="grow">
          <div className="exp-sum-value">
            {/* a new key once it is loaded, so it doesn't roll up from 0 */}
            <HeroMoney key={list.data ? 'total' : 'loading'} value={list.data?.total ?? 0} format={fmt} />
          </div>
          <div key={heading} className="exp-sum-label">{heading}</div>
          <div className="small mute">{count === 1 ? t('1 expense') : t('{n} expenses', { n: count })}</div>
        </div>
        {day && (
          <button type="button" className="btn text small" onClick={() => setDay(null)}>
            {t('Whole month')}
          </button>
        )}
        {/* 5.5.1 (owner: the greyed-out Export was hard to see): shown only when there is something to export */}
        {count > 0 && !day && <button type="button" className="btn text small" onClick={() => setExportOpen(true)}>
          <Download size={16} /> {t('Export')}
        </button>}
      </section>

      {weekEnd && <WeekGlasses end={weekEnd} filter={what.toString()} day={day} onDay={setDay} />}

      {/* 4.2.0: a payment that looks monthly is offered here too (it used to wait behind the dot on Recurring) */}
      {repeatList.length > 0 && !selecting && (
        <button type="button" className="nudge" onClick={() => setRecurringOpen(true)}>
          <Repeat size={18} aria-hidden="true" className="nudge-icon" />
          <span className="grow">
            <span className="txn-title">{t('Looks like it repeats')}</span>
            <span className="tiny mute block">
              {repeatList[0].description} · {t('In {n} of the last 4 months', { n: repeatList[0].months })}
            </span>
          </span>
          <span className="nudge-go">{t('Review')}</span>
        </button>
      )}

      <DueList />
      <PlannedDue />
      <QueuedList categories={data?.categories ?? []} currency={user.currency} />

      <SectionTitle
        trailing={
          <span className="row gap">
            {items.length > 1 && !selecting && (
              <button type="button" className="btn text small select-btn" onClick={() => setPicked(new Set())}>
                <ListChecks size={16} aria-hidden="true" /> {t('Select')}
              </button>
            )}
            <AddButton label={t('Add')} onClick={() => setForm({})} title={t('Add an expense')} />
          </span>
        }
      >
        {day ? dayLabel(day) : scope !== 'month' ? t('Results') : month === thisMonth(startDay) ? t('This month') : monthLabel(month)}
      </SectionTitle>
      {list.isLoading && <div className="spinner small" role="status" aria-label={t('Loading')} />}
      {list.isError && <p className="form-error">{(list.error as Error).message}</p>}
      {!list.isLoading && items.length === 0 && (
        <Empty text={day ? t('Nothing spent on this day.') : filtered || q ? t('No expenses match. Tap "+ Add" to log one.') : t('No expenses yet. Tap "+ Add" to log your first one.')} />
      )}
      {/* 2.1.0: these used to be tutorial tips; they now sit where they apply */}
      {items.length > 0 && items.length <= 5 && !filtered && !day && (
        <p className="tiny mute">{t('Tip: swipe a row left to delete it or right to edit it. Open one to log it again today.')}</p>
      )}
      {/* A ledger, newest first: the day stands in the margin, its total and its expenses beside it */}
      <div ref={listRef} className={`ledger list-motion ${selecting ? 'is-selecting' : ''}`}>
      {groupByDay(items).map(([day, rows]) => (
      <section key={day} className="ledger-day" aria-label={dayLabel(day)}>
      <h3 className="day-mark" data-motion-key={`d${day}`}>
        <DayMark iso={day} withMonth={months} />
      </h3>
      <div>
      {(rows.length > 1 || day >= yesterdayIso()) && (
        <div className="day-sum">
          <span>{day >= yesterdayIso() && day <= todayIso() ? dayLabel(day) : t('{n} expenses', { n: rows.length })}</span>
          <span>{fmt(rows.reduce((s, e) => s + e.amount, 0))}</span>
        </div>
      )}
      <div className="list">
        {rows.map((e) => (
          <SwipeRow
            key={e.id}
            motionKey={`e${e.id}`}
            className={`list-item ${picked?.has(e.id) ? 'is-picked' : ''}`}
            onDelete={() => del(e)}
            onEdit={() => setForm({ edit: e })}
            disabled={selecting}
            onLongPress={selecting ? undefined : () => setPicked(new Set([e.id]))}
          >
            <button
              className="list-main"
              aria-pressed={selecting ? picked!.has(e.id) : undefined}
              onClick={() => (selecting ? toggle(e.id) : setForm({ edit: e }))}
            >
              {selecting && (
                <span className="pick-box" aria-hidden="true">
                  {picked!.has(e.id) && <Check size={16} strokeWidth={3} />}
                </span>
              )}
              <span className="grow">
                <span className="txn-title">{e.description || e.categoryName}</span>
                <span className="tiny mute block">
                  <CatMark cat={data?.categories.find((c) => c.id === e.categoryId) ?? { name: e.categoryName }} />
                  {e.time ? `${fmtTime(e.time)} · ` : ''}
                  {e.categoryName}
                  {e.split ? ` · ${t('Split with {name}', { name: e.split.person })}` : ''}
                  {e.foreign ? ` · ${fmtMoney(e.foreign.amount, e.foreign.currency)}` : ''}
                  {accountName(e.accountId) ? ` · ${accountName(e.accountId)}` : ''}
                </span>
                {(e.tags?.length ?? 0) > 0 && (
                  <span className="row-tags">
                    {e.tags!.map((x) => (
                      <bdi key={x} className="tag">#{x}</bdi>
                    ))}
                  </span>
                )}
              </span>
              <span className="txn-amount">{fmt(e.amount, '−')}</span>
            </button>
            {/* The slot is kept on every row of a day with a receipt, so the amounts line up (2.1.2) */}
            {selecting ? null : e.hasReceipt ? (
              <button type="button" className="receipt-btn" aria-label={t('View receipt')} title={t('View receipt')} onClick={() => setViewing(e)}>
                <Paperclip size={16} />
              </button>
            ) : (
              rows.some((x) => x.hasReceipt) && <span className="receipt-btn receipt-slot" aria-hidden="true" />
            )}
            {!selecting && <DeleteButton label={t('Delete expense')} onClick={() => del(e)} />}
          </SwipeRow>
        ))}
      </div>
      </div>
      </section>
      ))}
      </div>
      {count > items.length && (
        <p className="tiny mute center">
          {t('Showing the newest {shown} of {count}. Narrow the filter to see others.', { shown: items.length, count })}
        </p>
      )}

      {selecting && (
        <div className="select-bar" role="toolbar" aria-label={t('Selected expenses')}>
          <button type="button" className="icon-btn small" aria-label={t('Stop selecting')} onClick={() => setPicked(null)}>
            <X size={18} />
          </button>
          <span className="grow select-count" aria-live="polite">
            {pickedIds.length === 0 ? t('Tap expenses to select them') : pickedIds.length === 1 ? t('1 selected') : t('{n} selected', { n: pickedIds.length })}
          </span>
          <button type="button" className="btn text small" onClick={() => setPicked(allPicked ? new Set() : new Set(items.map((e) => e.id)))}>
            {allPicked ? t('None') : t('All')}
          </button>
          <button type="button" className="btn tonal small" disabled={!pickedIds.length} onClick={() => setMoveOpen(true)}>
            <FolderInput size={16} aria-hidden="true" /> {t('Move')}
          </button>
          <button
            type="button"
            className="btn tonal small danger-text"
            disabled={!pickedIds.length}
            onClick={async () => {
              if (await bulk.remove(pickedIds)) setPicked(null);
            }}
          >
            <Trash2 size={16} aria-hidden="true" /> {t('Delete')}
          </button>
        </div>
      )}
      <Sheet open={moveOpen} onClose={() => setMoveOpen(false)} title={pickedIds.length === 1 ? t('Move 1 expense to') : t('Move {n} expenses to', { n: pickedIds.length })}>
        {moveOpen && (
          <div className="move-list">
            {(data?.categories ?? []).map((c) => (
              <button
                key={c.id}
                type="button"
                className="move-cat"
                onClick={async () => {
                  setMoveOpen(false);
                  if (await bulk.move(pickedIds, c.id, c.name)) setPicked(null);
                }}
              >
                <CategoryIcon cat={c} fallbackColor={COLORS.text} />
                <span className="grow">{c.name}</span>
              </button>
            ))}
          </div>
        )}
      </Sheet>
      <Sheet open={!!form} origin={form?.edit && `e${form.edit.id}`} onClose={() => setForm(null)} title={form?.edit ? t('Edit expense') : t('Add expense')} askFirst>
        {form && (
          <ExpenseForm
            key={form.edit ? `e${form.edit.id}` : form.copy ? `c${form.copy.id}` : 'new'}
            edit={form.edit}
            copy={form.copy}
            onDone={() => setForm(null)}
            onLogAgain={(e) => setForm({ copy: e })}
          />
        )}
      </Sheet>
      <Sheet open={exportOpen} onClose={() => setExportOpen(false)} title={t('Export these expenses')}>
        {exportOpen && (
          <>
            <p className="small mute" style={{ marginBottom: 12 }}>
              {count === 1 ? t('1 expense, with the filters you picked.') : t('{n} expenses, with the filters you picked.', { n: count })}
            </p>
            <ExportLinks
              kind="expenses"
              filters={{ from: params.get('from') ?? undefined, to: params.get('to') ?? undefined, q: q || undefined, categoryId: catId ? String(catId) : undefined, tag: tag ?? undefined }}
            />
          </>
        )}
      </Sheet>
      <Sheet open={recurringOpen} onClose={() => setRecurringOpen(false)} title={t('Recurring expenses')}>
        {recurringOpen && <RecurringManager />}
      </Sheet>
      <Sheet open={!!viewing} onClose={() => setViewing(null)} title={t('Receipt')}>
        {viewing && <ReceiptView expense={viewing} />}
      </Sheet>
    </div>
  );
}

/**
 * 4.2.0: delete several expenses, or move them to one category, in one go. Both answer with a toast that
 * has Undo: deleted ones come back from the trash, moved ones go back to the category each one had.
 */
function useBulkActions() {
  const { refresh } = useApp();
  const { toast, toastAction } = useOverlay();
  const qc = useQueryClient();
  const reload = async () => {
    await refresh();
    await qc.invalidateQueries({ queryKey: ['expenses'] });
  };
  const remove = async (ids: number[]) => {
    let undo: number[];
    try {
      undo = (await api<{ undo: number[] }>('/expenses/bulk-delete', 'POST', { ids })).undo;
    } catch (x) {
      toast((x as Error).message);
      return false;
    }
    hapticPattern('warning');
    await reload();
    toastAction(undo.length === 1 ? t('1 expense deleted') : t('{n} expenses deleted', { n: undo.length }), {
      label: t('Undo'),
      run: async () => {
        try {
          for (const id of undo) await api(`/undo/${id}`, 'POST');
          toast(t('Brought back.'));
        } catch (x) {
          toast((x as Error).message);
        }
        await reload();
      },
    });
    return true;
  };
  const move = async (ids: number[], categoryId: number, name: string) => {
    let moved: { id: number; from: number }[];
    try {
      moved = (await api<{ moved: { id: number; from: number }[] }>('/expenses/bulk-category', 'POST', { ids, categoryId })).moved;
    } catch (x) {
      toast((x as Error).message);
      return false;
    }
    haptic();
    await reload();
    toastAction(moved.length === 1 ? t('1 expense moved to {name}', { name }) : t('{n} expenses moved to {name}', { n: moved.length, name }), {
      label: t('Undo'),
      run: async () => {
        const byFrom = new Map<number, number[]>();
        for (const m of moved) if (m.from !== categoryId) byFrom.set(m.from, [...(byFrom.get(m.from) ?? []), m.id]);
        try {
          for (const [from, list] of byFrom) await api('/expenses/bulk-category', 'POST', { ids: list, categoryId: from });
          toast(t('Moved back.'));
        } catch (x) {
          toast((x as Error).message);
        }
        await reload();
      },
    });
    return true;
  };
  return { remove, move };
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`chip ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
      {children}
    </button>
  );
}

/** Shows an attached receipt: the photo itself, or a button to open the PDF. */
function ReceiptView({ expense, version = '' }: { expense: Expense; version?: string }) {
  const { fmt } = useApp();
  const [kind, setKind] = useState<'loading' | 'image' | 'pdf' | 'error'>('loading');
  const url = receiptUrl(expense.id, version);
  return (
    <div className="form">
      <p className="small mute">
        {expense.description || expense.categoryName} · {fmt(expense.amount)} · {shortDate(expense.date)}
      </p>
      {kind !== 'pdf' && kind !== 'error' && (
        <img
          className="receipt-img"
          src={url}
          alt={t('Receipt')}
          onLoad={() => setKind('image')}
          onError={() => setKind((k) => (k === 'loading' ? 'pdf' : 'error'))}
        />
      )}
      {kind === 'pdf' && (
        <a className="btn tonal block" href={url} target="_blank" rel="noreferrer">
          <FileText size={18} /> {t('Open PDF receipt')}
        </a>
      )}
      {kind === 'error' && <p className="form-error">{t('The receipt could not be loaded.')}</p>}
      <a className="btn ghost block" href={url} target="_blank" rel="noreferrer">
        {t('Open full size')}
      </a>
    </div>
  );
}

/** The category used for the last new expense on this device (per account). */
const lastCatKey = (u: User) => `bm-last-category:${u.id}`;
function lastCategory(u: User, ids: number[]): number | undefined {
  try {
    const v = Number(localStorage.getItem(lastCatKey(u)));
    return ids.includes(v) ? v : undefined;
  } catch {
    return undefined;
  }
}
function rememberCategory(u: User, id: number) {
  try {
    localStorage.setItem(lastCatKey(u), String(id));
  } catch {
    /* private mode: just don't remember */
  }
}

interface Suggestion { description: string; categoryId: number; count: number }

/**
 * "New category" inside Add expense (2.1.0): a name, then it is picked. No budget asked here; the
 * category shows on Budget with "No plan" until one is set.
 */
function NewCategory({ month, open: startOpen = false, onCreated }: { month: string; open?: boolean; onCreated: (id: number) => void }) {
  const { refresh } = useApp();
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set at once (state only changes on the next render), so a quick double Enter sends one request.
  const sending = useRef(false);
  if (!open) {
    return (
      <button type="button" className="btn text small new-cat-btn" onClick={() => setOpen(true)}>
        <Plus size={16} aria-hidden="true" /> {t('New category')}
      </button>
    );
  }
  const add = async () => {
    const n = name.trim();
    if (!n) return setErr(t('Enter a name.'));
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ id: number }>('/categories', 'POST', { name: n, month });
      await refresh();
      onCreated(r.id);
      setName('');
      if (!startOpen) setOpen(false);
    } catch (x) {
      setErr((x as Error).message);
    }
    sending.current = false;
    setBusy(false);
  };
  return (
    <div className="new-cat">
      <Field icon="category" label={t('New category name')}>
        <div className="row">
          <input
            className="input grow"
            value={name}
            maxLength={60}
            autoFocus={!startOpen}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void add();
              }
            }}
          />
          <button type="button" className="btn primary" disabled={busy} onClick={() => void add()}>
            {t('Add')}
          </button>
        </div>
      </Field>
      <FormError text={err} />
    </div>
  );
}

/**
 * 2.4.0 (critique: a big expense saved with no warning): what this expense does before it is saved.
 * "After this: Food has 115 EGP left" or "…is 12,385 EGP over budget", and what is left of the month.
 * Only for the budget month on screen; an edit counts without its old amount.
 */
function ImpactLine({ catId, amount, date, edit, tide }: { catId: number; amount: number | null; date: string; edit?: Expense; /** The tide above already shows the month. */ tide: boolean }) {
  const { summary: s, month, startDay, fmt, data } = useApp();
  if (!s || !amount || amount <= 0 || !inMonth(date, month, startDay)) return null;
  const before = edit && inMonth(edit.date, month, startDay) ? edit : undefined;
  const row = s.rows.find((r) => r.catId === catId);
  const name = data?.categories.find((c) => c.id === catId)?.name ?? '';
  const catLeft = row ? row.planned - row.actual + (before?.categoryId === catId ? before.amount : 0) - amount : null;
  const monthLeft = s.moneyLeft + (before?.amount ?? 0) - amount;
  const parts: string[] = [];
  if (row && row.planned > 0 && catLeft !== null) {
    parts.push(catLeft >= 0 ? t('{name} has {amount} left', { name, amount: fmt(catLeft) }) : t('{name} is {amount} over budget', { name, amount: fmt(-catLeft) }));
  }
  if (s.income > 0 && !tide) parts.push(monthLeft >= 0 ? t('{amount} left this month', { amount: fmt(monthLeft) }) : t('{amount} over for the month', { amount: fmt(-monthLeft) }));
  if (!parts.length) return null;
  const over = (catLeft !== null && row && row.planned > 0 && catLeft < 0) || monthLeft < 0;
  return (
    <p className={`impact-line ${over ? 'is-over' : ''}`} aria-live="polite">
      <span className="impact-label">{t('After this:')}</span> {parts.join(' · ')}
    </p>
  );
}

/**
 * Add or edit an expense: the same form everywhere (2.4.0). `quick` (the centre + and Home) only means
 * it starts on today instead of the month on screen.
 */
export function ExpenseForm({
  edit,
  copy,
  onDone,
  onLogAgain,
  quick = false,
  plan = false,
}: {
  edit?: Expense;
  /** "Log again": a new expense filled in from this one, dated today (no receipt). */
  copy?: Expense;
  onDone: () => void;
  /** Shown on an existing expense: opens a copy of it, dated today. */
  onLogAgain?: (e: Expense) => void;
  quick?: boolean;
  /** Opens on the Plan tab (More → Planned). */
  plan?: boolean;
}) {
  const { data, month, refresh, user, startDay, summary } = useApp();
  const { confirm, toast, toastAction } = useOverlay();
  const offline = useOffline();
  const qc = useQueryClient();
  const cats = data?.categories ?? [];
  const src = edit ?? copy;
  // "Amount" is the whole bill; with a split, my share is what gets recorded.
  const [amount, setAmount] = useState(src ? plain(src.amount + (src.split?.share ?? 0)) : '');
  const [tagText, setTagText] = useState((src?.tags ?? []).map((x) => `#${x}`).join(' '));
  const [splitOn, setSplitOn] = useState(!!src?.split);
  const [person, setPerson] = useState(src?.split?.person ?? '');
  const splitFriends = useFriends().data?.friends ?? [];
  const [splitFriend, setSplitFriend] = useState<number | null>(null);
  const [splitMode, setSplitMode] = useState<'even' | 'share'>(src?.split ? 'share' : 'even');
  const [theirShare, setTheirShare] = useState(src?.split ? plain(src.split.share) : '');
  const [fxOn, setFxOn] = useState(!!src?.foreign);
  const [fxAmount, setFxAmount] = useState(src?.foreign ? plain(src.foreign.amount) : '');
  const [fxCurrency, setFxCurrency] = useState(src?.foreign?.currency ?? CURRENCIES.find((c) => c !== user.currency) ?? 'USD');
  const [fxRate, setFxRate] = useState(src?.foreign ? String(src.foreign.rate) : '');
  // 2.4.0: tags, split, receipt and another currency fold under "More details" (open when this expense uses one).
  const [more, setMore] = useState(() => !!(src && ((src.tags?.length ?? 0) > 0 || src.split || src.foreign || edit?.hasReceipt)));
  const knownTags = useQuery({ queryKey: ['tags'], queryFn: () => api<{ tag: string; count: number }[]>('/tags'), enabled: more, staleTime: 60_000 });
  // 3.6.9 (critique): with no remembered category, start on the one used most often this month, not simply the first
  const mostUsed = mostUsedCategory(data?.expenses ?? [], cats.map((c) => c.id));
  const [catId, setCatId] = useState<number>(
    (src && cats.some((c) => c.id === src.categoryId) ? src.categoryId : undefined) ??
      lastCategory(user, cats.map((c) => c.id)) ?? mostUsed ?? cats[0]?.id ?? 0,
  );
  // Categories can arrive after the form opened (a brand-new account making its first one): never keep an id
  // that isn't in the list, or the picker would show one category while another (none) is saved.
  useEffect(() => {
    if (cats.length && !cats.some((c) => c.id === catId)) setCatId(lastCategory(user, cats.map((c) => c.id)) ?? mostUsed ?? cats[0].id);
  }, [cats, catId, user, mostUsed]);
  const [desc, setDesc] = useState(src?.description ?? '');
  // 4.0.0: the account it was paid from (the picker only shows once the user has an account)
  const accounts = useAccounts();
  const [account, setAccount] = useState<number | null>(() => (edit ? (edit.accountId ?? null) : (copy?.accountId ?? defaultAccountId(user, accounts))));
  const [date, setDate] = useState(edit?.date ?? (quick || copy ? todayIso() : defaultDate(month, startDay)));
  // 2.2.0: the time it was spent; a new expense starts at the phone's clock now (older ones may have none).
  const [time, setTime] = useState(edit ? (edit.time ?? '') : nowTime());
  // Most-used descriptions as tap-to-fill chips (new expenses only).
  const suggestions = useQuery({
    queryKey: ['suggestions'],
    queryFn: () => api<Suggestion[]>('/expenses/suggestions'),
    enabled: !edit,
    staleTime: 60_000,
  });
  const chips = (suggestions.data ?? []).filter((s) => s.description.toLowerCase() !== desc.trim().toLowerCase()).slice(0, 6);
  // 5.6.0 typed entry: "250 coffee yesterday" fills the amount, what for, the day and (when it can tell) the category.
  const [typed, setTyped] = useState('');
  const [chipPicked, setChipPicked] = useState(false);
  const typedSeq = useRef(0);
  const typedInput = useRef<HTMLInputElement>(null);
  const startDate = useRef(date);
  const typedSet = useRef({ amount: '', desc: '' });
  const history = useMemo(
    () => [
      ...(suggestions.data ?? []).map((s) => ({ description: s.description, categoryId: s.categoryId })),
      ...[...(data?.expenses ?? [])].sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ description: x.description, categoryId: x.categoryId })),
    ],
    [suggestions.data, data?.expenses],
  );
  const applyTyped = (v: string) => {
    setTyped(v);
    const seq = ++typedSeq.current;
    const q = parseQuickEntry(v, todayIso(), cats, history);
    // Only what this box filled in is replaced or cleared; an amount typed in the Amount field stays.
    const nextAmount = q.amount ? plain(q.amount) : '';
    if (q.amount || amount === typedSet.current.amount) setAmount(nextAmount);
    if (q.description || desc === typedSet.current.desc) setDesc(q.description);
    typedSet.current = { amount: nextAmount, desc: q.description };
    if (q.date && q.date > todayIso()) pickDate(q.date);
    else {
      setMode('spent');
      setDate(q.date ?? startDate.current);
    }
    if (q.categoryId) setCatId(q.categoryId);
    else if (q.description.trim().length >= 2) {
      // Not in the words or this month's list: ask what this text was filed under before (merchant rules, history).
      window.setTimeout(() => {
        if (seq !== typedSeq.current) return;
        void api<{ categories: (number | null)[] }>('/categorize', 'POST', { items: [q.description] })
          .then((r) => {
            const id = r.categories[0];
            if (seq === typedSeq.current && id && cats.some((c) => c.id === id)) setCatId(id);
          })
          .catch(() => undefined); // offline: the category stays as it was
      }, 450);
    }
    setErr(null);
  };
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 5.7.0: once it's saved the button says so with a check, for a moment, before the sheet closes
  const [saved, setSaved] = useState(false);
  const showSaved = () => {
    setSaved(true);
    return new Promise((done) => setTimeout(done, 600));
  };
  // 3.11.0 (owner: "Use a Plan tab"): Spent / Plan at the top of a new expense. A plan is for a day still to come,
  // asked about on that day, optionally in the phone calendar. Picking a later day under Spent moves to Plan.
  const [mode, setMode] = useState<'spent' | 'plan'>(plan ? 'plan' : 'spent');
  const [planDate, setPlanDate] = useState(() => dayAfter(todayIso()));
  const planning = !edit && mode === 'plan';
  const pickDate = (v: string) => {
    if (!edit && v > todayIso()) {
      setPlanDate(v);
      setMode('plan');
    } else setDate(v);
  };
  const [toCalendar, setToCalendar] = useState(true);
  const [calendarOk, setCalendarOk] = useState(false);
  useEffect(() => {
    void canAddToCalendar().then(setCalendarOk);
  }, []);

  // Receipt: keep the existing one, replace it with a new file, or remove it.
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removeExisting, setRemoveExisting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const hasExisting = !!edit?.hasReceipt && !removeExisting && !file;

  useEffect(() => {
    if (!file || file.type === 'application/pdf') {
      setPreview(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!(f.type.startsWith('image/') || f.type === 'application/pdf')) {
      setErr(t('Receipts must be a photo or a PDF.'));
      return;
    }
    setErr(null);
    setFile(f);
  };

  // The bill in my currency: typed in, or converted from the foreign amount at the given rate.
  const rate = parseRate(fxRate) ?? 0;
  const fxMinor = parseMoney(fxAmount);
  const total = fxOn ? (fxMinor && rate > 0 ? convert(fxMinor, rate) : null) : parseMoney(amount);
  const shares = splitOn && total ? splitShares(total, splitMode, parseMoney(theirShare) ?? 0) : null;
  const usedTags = parseTags(tagText).tags;
  const tagChips = (knownTags.data ?? []).filter((x) => !usedTags.includes(x.tag)).slice(0, 8);
  const people = [...new Set((data?.loans ?? []).filter((l) => !l.borrowed).map((l) => l.person.trim()))];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (planning) {
      const planned = parseMoney(amount);
      if (!planned || planned <= 0) return setErr(t('Enter an amount greater than 0.'));
      if (!planDate || planDate <= todayIso()) return setErr(t('Pick a day after today to plan an expense.'));
      setBusy(true);
      try {
        const p = await api<PlannedItem>('/planned', 'POST', { date: planDate, categoryId: catId, amount: planned, description: desc.trim(), accountId: account });
        rememberCategory(user, catId);
        rememberAccount(user, account);
        haptic();
        await qc.invalidateQueries({ queryKey: plannedKey });
        toast(t('Planned for {date}. Masrofy will ask you how it went that day.', { date: shortDate(planDate) }));
        onDone();
        if (calendarOk && toCalendar) void planToCalendar(p, p.description || cats.find((c) => c.id === catId)?.name || '', user.currency);
      } catch (x) {
        setErr((x as Error).message);
        setBusy(false);
      }
      return;
    }
    if (fxOn && (!fxMinor || !(rate > 0))) return setErr(t('Enter the amount in {currency} and the rate.', { currency: fxCurrency }));
    if (total === null || total <= 0) return setErr(t('Enter an amount greater than 0.'));
    if (!date) return setErr(t('Pick a date.'));
    const tags = parseTags(tagText);
    if (tags.bad) return setErr(t('"{tag}" is not a valid tag. Use letters, numbers, - or _.', { tag: tags.bad }));
    if (tags.tags.length > 5) return setErr(t('Use at most 5 tags.'));
    if (shares) {
      if (!person.trim()) return setErr(t('Who did you split it with?'));
      if (shares.their <= 0 || shares.mine <= 0) return setErr(t('Their share must be more than 0 and less than the total.'));
    }
    setBusy(true);
    const body = {
      date,
      categoryId: catId,
      description: desc.trim(),
      amount: shares ? shares.mine : total,
      tags: tags.tags,
      time: time || null,
      split: shares ? { person: person.trim(), share: shares.their, ...(splitFriend ? { friendId: splitFriend } : {}) } : null,
      foreign: fxOn ? { amount: fxMinor, currency: fxCurrency, rate } : null,
      accountId: account,
      // A receipt belongs to this one expense: never add it into the last one ("Add quick repeats together").
      ...(file ? { noMerge: true } : {}),
    };
    // No connection: a new expense waits on this phone and is sent later (edits need a connection).
    const saveOffline = async () => {
      if (file) {
        setErr(t('Receipts need a connection. Remove the photo to save this expense on the phone, or try again online.'));
        return setBusy(false);
      }
      await offline!.queue(body);
      rememberCategory(user, catId);
      rememberAccount(user, account);
      haptic();
      await showSaved();
      toast(t('Saved on this phone. It will be sent when you are back online.'));
      onDone();
    };
    if (!edit && offline && !navigator.onLine) return saveOffline();
    try {
      const done = await saveWithConfirm<Expense & { merged?: boolean }>(edit ? `/expenses/${edit.id}` : '/expenses', edit ? 'PUT' : 'POST', body, confirm);
      if (done === false) return setBusy(false);
      const seen = showSaved(); // runs while the numbers refresh
      // 2.7.0: a light buzz says it's saved; the warning pattern when this expense took its category over budget.
      const row = !edit && summary && inMonth(date, month, startDay) ? summary.rows.find((r) => r.catId === catId) : undefined;
      const wasLeft = row && row.planned > 0 ? row.planned - row.actual : null;
      if (wasLeft !== null && wasLeft >= 0 && wasLeft - body.amount < 0) hapticPattern('warning');
      else haptic();
      // Said once the sheet has closed: until then the button itself says so.
      let tell = () => {};
      const name = done.description || cats.find((c) => c.id === done.categoryId)?.name || '';
      if (done.merged) {
        tell = () => toast(t('Added to your last {name} expense: now {amount}.', { name, amount: fmtMoney(done.amount, user.currency) }));
      } else if (!edit) {
        // 2.7.0: "Koshary · 85 EGP added", with Undo (it goes to the trash like any delete)
        tell = () => toastAction(t('{name} · {amount} added', { name, amount: fmtMoney(done.amount, user.currency) }), {
          label: t('Undo'),
          run: () => {
            void api(`/expenses/${done.id}`, 'DELETE')
              .then(async () => {
                await refresh();
                await qc.invalidateQueries({ queryKey: ['expenses'] });
                toast(t('Expense removed.'));
              })
              .catch((x: Error) => toast(x.message));
          },
        });
      }
      if (!edit) rememberCategory(user, catId);
      if (!edit) rememberAccount(user, account);
      try {
        if (file) await uploadReceipt(done.id, await prepareReceipt(file));
        else if (edit?.hasReceipt && removeExisting) await api(`/expenses/${edit.id}/receipt`, 'DELETE');
      } catch (x) {
        toast(t('The expense was saved, but the receipt was not: {error}', { error: (x as Error).message }));
      }
      await refresh();
      await qc.invalidateQueries({ queryKey: ['expenses'] });
      await seen;
      onDone();
      tell();
    } catch (x) {
      setSaved(false);
      if (!edit && offline && isNetworkError(x)) return saveOffline();
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  // No categories yet: make one right here instead of sending the user to Budget first.
  if (cats.length === 0) {
    return (
      <div className="form">
        <p className="mute">{t('Name your first spending category, like Food or Transport. You can set a budget for it later.')}</p>
        <NewCategory month={month} open onCreated={setCatId} />
      </div>
    );
  }

  // The month's water at the top, as it will stand after this expense (new ones, in the month on screen).
  const tide = !edit && !planning && !!summary && summary.income > 0 && inMonth(date, month, startDay);
  const mine = Math.max(0, (shares ? shares.mine : total) ?? 0);
  // 5.6.0.1 (owner): Type it is the first field and takes the focus; underneath, what it understood.
  const typeIt = !edit && !copy && !fxOn;
  const understood = !!typed.trim() || chipPicked;
  const typedAmount = understood ? parseMoney(amount) : null;
  const typedCat = understood ? cats.find((c) => c.id === catId)?.name : undefined;
  // 6.1.10: what you often buy sits right under Type it: tap one, type the number, save.
  const showChips = typeIt && chips.length > 0 && !desc.trim() && !/\p{L}/u.test(typed);
  const oftenUsed = chips.length > 0 && (
    <div className={`chips suggestion-chips ${typeIt ? 'is-line' : 'wrap'}`} role="group" aria-label={t('Often used')}>
      {chips.map((s) => (
        <button
          key={s.description}
          type="button"
          className="chip"
          onMouseDown={typeIt ? (e) => e.preventDefault() : undefined} // the keyboard stays up for the number
          onClick={() => {
            setDesc(s.description);
            setChipPicked(true);
            if (cats.some((c) => c.id === s.categoryId)) setCatId(s.categoryId);
          }}
        >
          {s.description}
        </button>
      ))}
    </div>
  );

  return (
    <form onSubmit={submit} className="form">
      {!edit && (
        <SheetSide>
          <Segmented
            value={mode}
            onChange={(m) => (setMode(m), setErr(null))}
            options={[
              { value: 'spent', label: t('Spent') },
              { value: 'plan', label: t('Plan') },
            ]}
          />
        </SheetSide>
      )}
      {tide && (
        <LeftStrip
          left={summary.moneyLeft - mine}
          income={summary.income}
          label={summary.moneyLeft - mine < 0 ? t('over this month') : mine > 0 ? t('left after this') : t('left this month')}
        />
      )}
      {typeIt && (
        <div className="quick-type">
          <Field label={t('Type it')} hint={understood || showChips ? undefined : t('Fills in the form for you.')}>
            <span className="input-wrap">
              <input
                ref={typedInput}
                className="input"
                value={typed}
                onChange={(e) => applyTyped(e.target.value)}
                placeholder={t('250 coffee yesterday')}
                maxLength={120}
                dir="auto"
                enterKeyHint="done"
                autoComplete="off"
                autoFocus
              />
              {understood && (
                <button
                  type="button"
                  className="input-icon-btn"
                  aria-label={t('Clear what you typed')}
                  onClick={(e) => {
                    e.preventDefault();
                    applyTyped('');
                    if (chipPicked) setDesc('');
                    setChipPicked(false);
                    typedInput.current?.focus();
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </span>
          </Field>
          {understood && (
            <div className="quick-got" aria-live="polite">
              <span className="quick-got-label">{t('Got it:')}</span>
              {typedAmount ? <span className="quick-got-item">{fmtMoney(typedAmount, user.currency)}</span> : <span className="quick-got-item is-missing">{t('How much? Add a number')}</span>}
              {desc.trim() && <span className="quick-got-item">{desc.trim()}</span>}
              <span className="quick-got-item">{dayLabel(planning ? planDate : date)}</span>
              {typedCat && <span className="quick-got-item">{typedCat}</span>}
            </div>
          )}
          {showChips && oftenUsed}
        </div>
      )}
      {fxOn && !planning ? (
        <div className="fx-box">
          <div className="grid2">
            <Field big label={t('Amount in {currency}', { currency: fxCurrency })}>
              <MoneyInput value={fxAmount} onChange={setFxAmount} suffix={fxCurrency} autoFocus={!edit && !copy && !typeIt} calc />
            </Field>
            <Field icon="currency" label={t('Currency')}>
              <select className="input" value={fxCurrency} onChange={(e) => setFxCurrency(e.target.value)}>
                {CURRENCIES.filter((c) => c !== user.currency).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field icon="currency" label={t('Rate: 1 {from} = ? {to}', { from: fxCurrency, to: user.currency })}>
            <input className="input" dir="ltr" inputMode="decimal" value={fxRate} onChange={(e) => setFxRate(e.target.value)} placeholder="49.50" />
          </Field>
          <p className="small" aria-live="polite">
            {total ? t('= {amount} in your currency', { amount: fmtMoney(total, user.currency) }) : t('Type the amount and the rate to see it in your currency.')}
          </p>
        </div>
      ) : (
        <Field big label={splitOn && !planning ? t('Total paid') : t('Amount')}>
          <MoneyInput value={amount} onChange={setAmount} suffix={user.currency} autoFocus={!edit && !copy && !typeIt} calc />
        </Field>
      )}
      <Field icon="category" label={t('Category')}>
        <select className="input" value={catId} onChange={(e) => setCatId(Number(e.target.value))}>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      {!planning && <ImpactLine catId={catId} amount={shares ? shares.mine : total} date={date} edit={edit} tide={tide} />}
      <NewCategory month={month} onCreated={setCatId} />
      <Field icon="note" label={t('What for? (optional)')}>
        <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={200} />
      </Field>
      {!typeIt && oftenUsed}
      <AccountPicker value={account} onChange={setAccount} />
      {planning ? (
        <>
          <Field icon="calendar" label={t('Day')}>
            <input type="date" className="input" min={dayAfter(todayIso())} value={planDate} onChange={(e) => setPlanDate(e.target.value)} required />
          </Field>
          <p className="plan-note small" aria-live="polite">
            <CalendarClock size={18} aria-hidden="true" />
            <span>{t('On {date}, Masrofy asks you how much you really spent.', { date: shortDate(planDate) })}</span>
          </p>
          {calendarOk && (
            <div className="toggle-row">
              <label className="grow small" htmlFor="plan-calendar">
                {t('Add to phone calendar')}
              </label>
              <input id="plan-calendar" type="checkbox" className="switch" checked={toCalendar} onChange={(e) => setToCalendar(e.target.checked)} />
            </div>
          )}
        </>
      ) : (
        <>
          <DateChips value={date} onChange={pickDate} />
          <Field icon="clock" label={t('Time')} hint={edit && !edit.time ? t('Older expenses have no time. Add one if you like.') : undefined}>
            <input type="time" className="input time-input" dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </>
      )}

      {/* 2.4.0 (critique: two different add sheets): one form everywhere; the rarer parts fold away here */}
      {planning ? null : !more ? (
        <button type="button" className="more-details" aria-expanded={false} onClick={() => setMore(true)}>
          <ChevronDown size={18} aria-hidden="true" />
          <span className="grow">
            {t('More details')}
            <span className="tiny mute block">{t('Tags, split with someone, receipt, another currency')}</span>
          </span>
        </button>
      ) : (
        <label className="check">
          <input type="checkbox" className="switch" checked={fxOn} onChange={(e) => setFxOn(e.target.checked)} />
          <span>{t('Paid in another currency')}</span>
        </label>
      )}

      {more && !planning && (
        <>
          <Field icon="tags" label={t('Tags (optional)')} hint={t('Up to 5, like #trip #friends. Tap one below to add it.')}>
            <input className="input" dir="auto" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder={t('#trip #friends')} autoCapitalize="none" />
          </Field>
          {tagChips.length > 0 && (
            <div className="chips wrap suggestion-chips" role="group" aria-label={t('Your tags')}>
              {tagChips.map((x) => (
                <button key={x.tag} type="button" className="chip" onClick={() => setTagText((s) => `${s.trim()} #${x.tag}`.trim())}>
                  <bdi>#{x.tag}</bdi>
                </button>
              ))}
            </div>
          )}

          <label className="check">
            <input type="checkbox" className="switch" checked={splitOn} onChange={(e) => setSplitOn(e.target.checked)} />
            <span>
              {t('Split with someone')}
              <span className="tiny mute block">{t('You record your share; their share goes to "Owed to me" in Loans.')}</span>
            </span>
          </label>
          {splitOn && (
            <div className="split-box">
              <Field icon="person" label={t('Split with')}>
                <input className="input" value={person} onChange={(e) => (setPerson(e.target.value), setSplitFriend(null))} maxLength={60} list="split-people" placeholder={t('Type here')} />
                <datalist id="split-people">
                  {people.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </Field>
              {/* 3.0.0: a friend on Masrofy sees their part as a loan too */}
              {splitFriends.length > 0 && (
                <div className="chips wrap" role="group" aria-label={t('Friends on Masrofy')}>
                  {splitFriends.map((f) => (
                    <button
                      type="button"
                      key={f.userId}
                      className={`chip ${splitFriend === f.userId ? 'on' : ''}`}
                      aria-pressed={splitFriend === f.userId}
                      onClick={() => (splitFriend === f.userId ? setSplitFriend(null) : (setSplitFriend(f.userId), setPerson(f.username)))}
                    >
                      {f.username}
                    </button>
                  ))}
                </div>
              )}
              {splitFriend !== null && <p className="tiny mute">{t('{name} will see their part as a loan in Masrofy.', { name: person })}</p>}
              <Segmented
                value={splitMode}
                onChange={setSplitMode}
                options={[
                  { value: 'even', label: t('Half each') },
                  { value: 'share', label: t('Their share') },
                ]}
              />
              {splitMode === 'share' && (
                <Field icon="currency" label={t('Their share')}>
                  <MoneyInput value={theirShare} onChange={setTheirShare} suffix={user.currency} calc />
                </Field>
              )}
              {shares && shares.their > 0 && shares.mine > 0 && (
                <p className="small" aria-live="polite">
                  {t('You pay {mine} · {name} owes you {their}', {
                    mine: fmtMoney(shares.mine, user.currency),
                    their: fmtMoney(shares.their, user.currency),
                    name: person.trim() || t('they'),
                  })}
                </p>
              )}
            </div>
          )}
        </>
      )}

      {more && !planning && (
      <div className="field">
        <span className="field-label">{t('Receipt (optional)')}</span>
        <input
          ref={fileInput}
          type="file"
          accept={RECEIPT_ACCEPT}
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {file ? (
          <div className="receipt-chip">
            {preview ? <img src={preview} alt="" /> : <FileText size={22} />}
            <span className="grow ellipsis">{file.name}</span>
            <button type="button" className="btn text small" onClick={() => setFile(null)}>
              {t('Remove')}
            </button>
          </div>
        ) : hasExisting ? (
          <div className="receipt-chip">
            <img src={receiptUrl(edit!.id)} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />
            <Paperclip size={18} />
            <a className="grow ellipsis link" href={receiptUrl(edit!.id)} target="_blank" rel="noreferrer">
              {t('Receipt attached')}
            </a>
            <button type="button" className="btn text small" onClick={() => fileInput.current?.click()}>
              {t('Replace')}
            </button>
            <button type="button" className="btn text small danger-text" onClick={() => setRemoveExisting(true)}>
              {t('Remove')}
            </button>
          </div>
        ) : isNative() ? (
          // In the Android app: the camera, Android's photo picker (no storage permission), or a file.
          <div className="attach-row">
            <button type="button" className="attach-btn" onClick={async () => pick((await nativeReceiptPhoto('CAMERA')) ?? undefined)}>
              <Camera size={18} /> {t('Take a photo')}
            </button>
            <button type="button" className="attach-btn" onClick={async () => pick((await nativeReceiptPhoto('PHOTOS')) ?? undefined)}>
              <ImageIcon size={18} /> {t('From gallery')}
            </button>
            <button type="button" className="attach-btn" onClick={() => fileInput.current?.click()}>
              <Paperclip size={18} /> {t('PDF or file')}
            </button>
          </div>
        ) : (
          <button type="button" className="attach-btn" onClick={() => fileInput.current?.click()}>
            <Paperclip size={18} /> {t('Attach a photo or PDF')}
          </button>
        )}
        {removeExisting && !file && <span className="field-hint">{t('The receipt will be removed when you save.')}</span>}
      </div>
      )}

      <FormError text={err} />
      <SaveButton label={edit ? t('Save changes') : planning ? t('Plan for {date}', { date: shortDate(planDate) }) : t('Add expense')} busy={busy} done={saved ? (edit ? t('Changes saved') : t('Added')) : undefined} />
      {edit && onLogAgain && (
        <button type="button" className="btn ghost block log-again" onClick={() => onLogAgain(edit)}>
          <CopyPlus size={18} /> {t('Log again today')}
        </button>
      )}
    </form>
  );
}

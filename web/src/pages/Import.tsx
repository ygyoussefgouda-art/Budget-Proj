import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileUp, Undo2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { AccountPicker, defaultAccountId, rememberAccount, useAccounts } from '../components/AccountPicker';
import { useOverlay } from '../components/Overlays';
import { COLORS, Field, FormError, IconButton, PageHeader, SectionTitle } from '../components/ui';
import { findHeader, guessColumns, importKeys, parseCsv, toRows, type Mapping, type StatementRow, type Table } from '../domain/statement';
import { readXlsx } from '../domain/xlsxRead';
import { t } from '../i18n';
import { shortDate, useApp } from '../state';

/**
 * 5.0.0 "Import a bank statement" (owner: "plan everything" after asking about InstaPay, Vodafone Cash and banks).
 * The file is read here and never uploaded: the user checks the columns, ticks the rows, picks categories, and
 * only those rows are sent. The same file imported twice adds nothing; a whole import can be undone.
 */
const MAX_ROWS = 500;
interface Preview { status: 'new' | 'imported' | 'maybe'; categoryId: number | null }
interface Pending extends StatementRow { key: string; status: Preview['status']; include: boolean; categoryId: number | null }
interface PastImport { id: number; source: string; createdAt: string; expenses: number; incomes: number }
const importsKey = ['imports'];

/** Bank CSVs are UTF-8, or Windows Arabic (1256) when exported from older systems. */
function decode(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1256').decode(buf);
  }
}

const profileKey = (uid: number, headers: string[]) => `bm-import-profile:${uid}:${headers.join('|').toLowerCase().slice(0, 300)}`;
/** "1 expense", "3 incomes" */
const count = (n: number, what: 'expense' | 'income') =>
  what === 'expense' ? (n === 1 ? t('1 expense') : t('{n} expenses', { n })) : n === 1 ? t('1 income') : t('{n} incomes', { n });
const complete = (m: Mapping) => m.date >= 0 && (m.amount >= 0 || m.debit >= 0 || m.credit >= 0);

export default function Import() {
  const { data, fmt, user, refresh } = useApp();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { toastAction, confirm, toast } = useOverlay();
  const accounts = useAccounts();
  const cats = data?.categories ?? [];
  const fileRef = useRef<HTMLInputElement>(null);
  const [accountId, setAccountId] = useState<number | null>(() => defaultAccountId(user, accounts));
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<Table | null>(null);
  const [header, setHeader] = useState(0);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [showColumns, setShowColumns] = useState(false);
  const [rows, setRows] = useState<Pending[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [cut, setCut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const past = useQuery({ queryKey: importsKey, queryFn: () => api<{ imports: PastImport[] }>('/imports') });

  const headers = table?.[header] ?? [];

  async function open(file: File | undefined) {
    if (!file) return;
    setError('');
    setRows(null);
    try {
      const buf = await file.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 2));
      const isZip = head[0] === 0x50 && head[1] === 0x4b; // "PK": an .xlsx
      if (/\.xls$/i.test(file.name)) throw new Error(t('Old Excel files (.xls) can’t be read. Save it as .xlsx or CSV and try again.'));
      const tab = isZip ? await readXlsx(buf) : parseCsv(decode(buf));
      if (tab.length < 2) throw new Error(t('This file has no rows to import.'));
      const h = findHeader(tab);
      let m = guessColumns(tab[h]);
      try {
        const saved = localStorage.getItem(profileKey(user.id, tab[h]));
        if (saved) m = { ...m, ...(JSON.parse(saved) as Mapping) };
      } catch {
        /* private mode */
      }
      setFileName(file.name);
      setTable(tab);
      setHeader(h);
      setMapping(m);
      if (complete(m)) await review(tab, h, m);
      else setShowColumns(true);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('This file can’t be read. Use a CSV or Excel (.xlsx) statement.'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function review(tab = table, h = header, m = mapping) {
    if (!tab || !m) return;
    setError('');
    const read = toRows(tab, m, h);
    if (!read.rows.length) {
      setError(t('No rows with a date and an amount were found. Check the columns.'));
      setShowColumns(true);
      return;
    }
    try {
      localStorage.setItem(profileKey(user.id, tab[h]), JSON.stringify(m));
    } catch {
      /* private mode */
    }
    const list = read.rows.slice(0, MAX_ROWS);
    setCut(read.rows.length > MAX_ROWS);
    setSkipped(read.skipped);
    const keys = importKeys(list);
    setBusy(true);
    try {
      const pre = await api<{ rows: Preview[] }>('/imports/preview', 'POST', { rows: list.map((r, i) => ({ ...r, importKey: keys[i] })) });
      setRows(list.map((r, i) => ({ ...r, key: keys[i], status: pre.rows[i].status, include: pre.rows[i].status === 'new', categoryId: pre.rows[i].categoryId })));
      setShowColumns(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not check the rows. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const chosen = useMemo(() => (rows ?? []).filter((r) => r.include), [rows]);
  const nExp = chosen.filter((r) => r.kind === 'expense').length;
  const nInc = chosen.length - nExp;
  const missing = chosen.filter((r) => r.kind === 'expense' && !r.categoryId).length;
  const update = (key: string, patch: Partial<Pending>) => setRows((rs) => rs && rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function undo(id: number) {
    await api(`/imports/${id}`, 'DELETE');
    await Promise.all([qc.invalidateQueries({ queryKey: importsKey }), qc.invalidateQueries(), refresh()]);
  }

  async function add() {
    if (!chosen.length) return;
    if (missing) return setError(t('Pick a category for {n} expenses.', { n: missing }));
    setBusy(true);
    setError('');
    try {
      const out = await api<{ batchId: number | null; added: number; skipped: number }>('/imports', 'POST', {
        accountId,
        source: fileName.slice(0, 60),
        rows: chosen.map((r) => ({ date: r.date, amount: r.amount, kind: r.kind, description: r.description, importKey: r.key, categoryId: r.kind === 'expense' ? r.categoryId : undefined })),
      });
      rememberAccount(user, accountId);
      await Promise.all([qc.invalidateQueries(), refresh()]);
      setRows(null);
      setTable(null);
      setFileName('');
      if (out.batchId) {
        const id = out.batchId;
        toastAction(t('Added {n} entries from the statement.', { n: out.added }), { label: t('Undo'), run: () => void undo(id) }, 8000);
      } else toast(t('Nothing new: these rows were already imported.'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not import. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const colSelect = (label: string, field: keyof Mapping) => (
    <Field label={label}>
      <select className="input" value={mapping?.[field] ?? -1} onChange={(e) => setMapping((m) => m && { ...m, [field]: Number(e.target.value) })}>
        <option value={-1}>{t('None')}</option>
        {headers.map((h, i) => (
          <option key={i} value={i}>
            {h || t('Column {n}', { n: i + 1 })}
          </option>
        ))}
      </select>
    </Field>
  );

  const statusLabel = (s: Pending['status']) => (s === 'imported' ? t('Already imported') : s === 'maybe' ? t('Maybe already in Masrofy') : '');

  return (
    <div className="page import-page">
      <PageHeader title={t('Import a statement')} left={<IconButton icon={ArrowLeft} label={t('Back')} onClick={() => nav('/settings/data')} flip />} />

      {!rows && !showColumns && (
        <section className="form">
          <p className="small mute">
            {t('Download a statement from your bank’s app or website as CSV or Excel, then pick it here. The file stays on your phone; you check every row before anything is added.')}
          </p>
          <AccountPicker value={accountId} onChange={setAccountId} label={t('Statement of')} />
          <button type="button" className="btn primary block" disabled={busy} onClick={() => fileRef.current?.click()}>
            <FileUp size={18} aria-hidden="true" /> {t('Choose a file')}
          </button>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => void open(e.target.files?.[0])} />
          <FormError text={error || null} />
        </section>
      )}

      {showColumns && table && mapping && (
        <section className="form">
          <SectionTitle>{t('Which column is which?')}</SectionTitle>
          <p className="small mute import-file">{fileName}</p>
          {colSelect(t('Date'), 'date')}
          {colSelect(t('Description'), 'description')}
          {colSelect(t('Money out'), 'debit')}
          {colSelect(t('Money in'), 'credit')}
          {colSelect(t('Amount (+ in, − out)'), 'amount')}
          <FormError text={error || null} />
          <div className="stack">
            <button type="button" className="btn primary block" disabled={busy || !complete(mapping)} onClick={() => void review()}>
              {t('Continue')}
            </button>
            <button type="button" className="btn text block" onClick={() => { setShowColumns(false); setTable(null); setRows(null); }}>
              {t('Cancel')}
            </button>
          </div>
        </section>
      )}

      {rows && (
        <>
          <section className="form import-head">
            <div className="row between">
              <strong className="import-file">{fileName}</strong>
              <button type="button" className="btn text small" onClick={() => setShowColumns(true)}>
                {t('Columns')}
              </button>
            </div>
            <p className="small mute">
              {rows.length === 1 ? t('1 row found.') : t('{n} rows found.', { n: rows.length })}
              {skipped > 0 && ` ${skipped === 1 ? t('1 row skipped (a balance, a total or no amount).') : t('{n} rows skipped (balances, totals or no amount).', { n: skipped })}`}
              {cut && ` ${t('Only the first {n} rows are shown; import the rest from a shorter statement.', { n: MAX_ROWS })}`}
            </p>
            {cats.length > 0 && missing > 0 && (
              <Field label={t('Category for the rest')}>
                <select className="input" value="" onChange={(e) => { const id = Number(e.target.value); setRows((rs) => rs && rs.map((r) => (r.kind === 'expense' && !r.categoryId ? { ...r, categoryId: id } : r))); }}>
                  <option value="">{t('Pick a category')}</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </section>
          <div className="list is-open import-rows">
            {rows.map((r) => (
              <div key={r.key} className={`list-item import-row ${r.include ? '' : 'off'}`}>
                <label className="import-check">
                  <input type="checkbox" checked={r.include} onChange={(e) => update(r.key, { include: e.target.checked })} />
                  <span className="grow">
                    <span className="txn-title">{r.description || (r.kind === 'income' ? t('Money in') : t('Expense'))}</span>
                    <span className="tiny mute block">
                      {shortDate(r.date)}
                      {r.kind === 'income' && ` · ${t('Money in')}`}
                      {r.status !== 'new' && ` · ${statusLabel(r.status)}`}
                    </span>
                  </span>
                  <span className="txn-amount" style={{ color: r.kind === 'income' ? COLORS.accent : COLORS.text }}>
                    {fmt(r.amount, r.kind === 'income' ? '+' : '−')}
                  </span>
                </label>
                {r.kind === 'expense' && r.include && (
                  <select
                    className="input import-cat"
                    aria-label={t('Category')}
                    value={r.categoryId ?? ''}
                    onChange={(e) => update(r.key, { categoryId: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">{t('Pick a category')}</option>
                    {cats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
          <div className="import-bar">
            <FormError text={error || null} />
            <button type="button" className="btn primary block" disabled={busy || !chosen.length} onClick={() => void add()}>
              {t('Add {what}', { what: [nExp && count(nExp, 'expense'), nInc && count(nInc, 'income')].filter(Boolean).join(t(' and ')) || count(0, 'expense') })}
            </button>
            <button type="button" className="btn text block" onClick={() => { setRows(null); setTable(null); }}>
              {t('Cancel')}
            </button>
          </div>
        </>
      )}

      {!rows && !showColumns && (past.data?.imports.length ?? 0) > 0 && (
        <>
          <SectionTitle>{t('Recent imports')}</SectionTitle>
          <div className="list is-open">
            {past.data!.imports.map((p) => (
              <div key={p.id} className="list-item">
                <div className="list-main">
                <span className="grow">
                  <span className="txn-title">{p.source || t('Statement')}</span>
                  <span className="tiny mute block">
                    {shortDate(p.createdAt.slice(0, 10))} · {[count(p.expenses, 'expense'), count(p.incomes, 'income')].join(', ')}
                  </span>
                </span>
                </div>
                <IconButton
                  icon={Undo2}
                  label={t('Undo this import')}
                  onClick={async () => {
                    if (await confirm(t('Undo this import?'), t('The {n} entries it added will be deleted. Entries you added yourself stay.', { n: p.expenses + p.incomes }), t('Undo import'))) await undo(p.id);
                  }}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * 5.0.0 bank statement import: turn a CSV (or the cells of an Excel sheet, see xlsxRead.ts) into rows the user
 * reviews. Pure: no DOM, no network. The file never leaves the phone; only the rows the user ticks are sent.
 *
 * Money is integer minor units (CLAUDE.md). Amounts are parsed from text with integer maths, never floats.
 */

export type Table = string[][];
export interface Mapping {
  date: number;
  description: number;
  /** A single signed column (negative = money out), or -1 when the statement has debit/credit columns. */
  amount: number;
  debit: number;
  credit: number;
}
export interface StatementRow {
  date: string;
  description: string;
  /** Positive minor units. */
  amount: number;
  kind: 'expense' | 'income';
}

const AR_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};
/** Arabic-Indic and Persian digits to 0-9, Arabic decimal/thousands marks to . and , */
export const westernDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (c) => AR_DIGITS[c]).replace(/٫/g, '.').replace(/[٬،]/g, ',');

// ---- CSV ----

/** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes; the separator is detected (, ; or tab). */
export function parseCsv(text: string): Table {
  const src = text.replace(/^﻿/, '');
  const firstLines = src.split(/\r?\n/).slice(0, 5).join('\n');
  const count = (ch: string) => firstLines.split(ch).length - 1;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows: Table = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''));
}

// ---- Columns ----

const HEADS: Record<keyof Mapping, RegExp> = {
  date: /^(transaction |trans\.? |posting |value |book(ing)? )?date$|^تاريخ|التاريخ|^date\b/i,
  description: /description|details|narrative|particulars|remarks|memo|merchant|البيان|الوصف|التفاصيل|بيان/i,
  debit: /debit|withdraw|paid out|money out|^dr\.?$|مدين|سحب|خصم/i,
  credit: /credit|deposit|paid in|money in|^cr\.?$|دائن|إيداع|ايداع|إضافة/i,
  amount: /^amount|^value$|المبلغ|القيمة/i,
};

/** Where the header row is: the first of the first 15 rows that names a date and some money column. */
export function findHeader(t: Table): number {
  for (let i = 0; i < Math.min(t.length, 15); i++) {
    const m = guessColumns(t[i]);
    if (m.date >= 0 && (m.amount >= 0 || m.debit >= 0 || m.credit >= 0)) return i;
  }
  return 0;
}

export function guessColumns(headers: string[]): Mapping {
  const h = headers.map((x) => x.trim());
  const find = (k: keyof Mapping, skip: number[] = []) => h.findIndex((x, i) => !skip.includes(i) && x !== '' && HEADS[k].test(x));
  const date = find('date');
  const debit = find('debit', [date]);
  const credit = find('credit', [date, debit]);
  const amount = debit >= 0 || credit >= 0 ? -1 : find('amount', [date]);
  const description = find('description', [date, debit, credit, amount]);
  return { date, description, amount, debit, credit };
}

// ---- Values ----

/**
 * "1,234.50", "1.234,50", "(250.00)", "−250", "EGP 250", "250 جنيه", "250 CR" → signed minor units, or null.
 * CR / DR suffixes (some banks) set the sign.
 */
export function parseAmount(raw: string): number | null {
  let s = westernDigits(raw ?? '').trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (/\bdr\.?$/i.test(s)) neg = true;
  s = s.replace(/\b(cr|dr)\.?$/i, '');
  if (/^\s*[-−‐–]|[-−‐–]\s*$/.test(s)) neg = !neg;
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let int = s;
  let frac = '';
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? '.' : ',';
    const at = Math.max(lastDot, lastComma);
    int = s.slice(0, at).replace(/[.,]/g, '');
    frac = s.slice(at + 1);
    if (dec === ',' && frac.length === 3) return null; // ambiguous; never seen in a real statement
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = s.split(mark);
    const tail = parts[parts.length - 1];
    // One mark with exactly three digits after it (or several marks) is a thousands separator.
    if (parts.length > 2 || (tail.length === 3 && mark === ',')) int = parts.join('');
    else {
      int = parts.slice(0, -1).join('');
      frac = tail;
    }
  }
  if (!/^\d*$/.test(int) || !/^\d*$/.test(frac) || frac.length > 3) return null;
  const cents = Number(int || '0') * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return neg ? -cents : cents;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
};
const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= last ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const year = (y: number) => (y < 100 ? 2000 + y : y);

/** Excel's day number (1900 system) to YYYY-MM-DD. */
export function excelDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 36526 || serial > 73415) return null; // 2000-01-01 .. 2100-12-31
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000).toISOString().slice(0, 10);
}

/**
 * dd/mm/yyyy (Egyptian banks), yyyy-mm-dd, dd-MMM-yy, "05 Dec 2026", ISO with a time, or an Excel serial.
 * `dayFirst` false reads 12/05/2026 as 5 December (set from the file when a day > 12 shows up in the second place).
 */
export function parseDate(raw: string, dayFirst = true): string | null {
  const s = westernDigits(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) return excelDate(Number(s));
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) return dayFirst ? valid(year(+m[3]), +m[2], +m[1]) : valid(year(+m[3]), +m[1], +m[2]);
  m = s.match(/^(\d{1,2})[-/. ]([a-z؀-ۿ]+)[-/., ]+(\d{2,4})\b/);
  if (m && MONTHS[m[2]]) return valid(year(+m[3]), MONTHS[m[2]], +m[1]);
  m = s.match(/^([a-z]+)[ -](\d{1,2}),? (\d{4})\b/);
  if (m && MONTHS[m[1]]) return valid(+m[3], MONTHS[m[1]], +m[2]);
  return null;
}

/** Whether a file writes dates month-first (some exports from abroad): any "a/b/yyyy" with b > 12. */
export function looksMonthFirst(values: string[]): boolean {
  let monthFirst = false;
  for (const v of values) {
    const m = westernDigits(v).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) return false;
    if (+m[2] > 12) monthFirst = true;
  }
  return monthFirst;
}

const SKIP = /opening balance|closing balance|balance (brought|carried) forward|^total|^الإجمالي|^اجمالي|رصيد (افتتاحي|ختامي|سابق)/i;

/** The rows under the header, read with the mapping. Rows without a date or an amount, and totals, are skipped. */
export function toRows(t: Table, mapping: Mapping, headerRow: number): { rows: StatementRow[]; skipped: number } {
  const body = t.slice(headerRow + 1);
  const dayFirst = !looksMonthFirst(body.map((r) => r[mapping.date] ?? ''));
  const rows: StatementRow[] = [];
  let skipped = 0;
  for (const r of body) {
    const description = (mapping.description >= 0 ? r[mapping.description] ?? '' : '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const date = parseDate(r[mapping.date] ?? '', dayFirst);
    let signed: number | null = null;
    if (mapping.amount >= 0) signed = parseAmount(r[mapping.amount] ?? '');
    else {
      const out = mapping.debit >= 0 ? parseAmount(r[mapping.debit] ?? '') : null;
      const inn = mapping.credit >= 0 ? parseAmount(r[mapping.credit] ?? '') : null;
      if (out) signed = -Math.abs(out);
      else if (inn) signed = Math.abs(inn);
    }
    if (!date || !signed || SKIP.test(description)) {
      skipped++;
      continue;
    }
    rows.push({ date, description, amount: Math.abs(signed), kind: signed < 0 ? 'expense' : 'income' });
  }
  return { rows, skipped };
}

// ---- Import keys ----

/** FNV-1a 32-bit, twice with different seeds: a short stable id, not a security hash. */
export function fnv(s: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

/**
 * The same statement row always gets the same key, so importing a file twice adds nothing. `occurrence` tells
 * two identical rows in one file apart (two coffees of the same price on the same day).
 */
export function importKey(row: StatementRow, occurrence: number): string {
  const text = `${row.date}|${row.amount}|${row.kind}|${row.description.toLowerCase().replace(/\s+/g, ' ').trim()}|${occurrence}`;
  return `st-${fnv(text, 2166136261)}${fnv(text, 374761393)}`;
}

/** Keys for a whole list, counting identical rows in order. */
export function importKeys(rows: StatementRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${r.date}|${r.amount}|${r.kind}|${r.description.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return importKey(r, n);
  });
}

import { describe, expect, it } from 'vitest';
import { findHeader, guessColumns, importKey, importKeys, parseAmount, parseCsv, parseDate, toRows } from './statement';

describe('parseCsv', () => {
  it('reads quotes, doubled quotes, newlines in quotes and a BOM', () => {
    expect(parseCsv('﻿a,b\n"x, y","say ""hi"""\n"two\nlines",3\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['two\nlines', '3'],
    ]);
  });
  it('detects ; and tab separators and drops empty lines', () => {
    expect(parseCsv('a;b\r\n1;2\r\n\r\n')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('columns', () => {
  it('guesses debit/credit statements in English', () => {
    expect(guessColumns(['Transaction Date', 'Value Date', 'Description', 'Debit', 'Credit', 'Balance'])).toEqual({
      date: 0, description: 2, amount: -1, debit: 3, credit: 4,
    });
  });
  it('guesses Arabic headers and a signed amount column', () => {
    expect(guessColumns(['التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد'])).toMatchObject({ date: 0, description: 1, debit: 2, credit: 3 });
    expect(guessColumns(['Date', 'Details', 'Amount'])).toEqual({ date: 0, description: 1, amount: 2, debit: -1, credit: -1 });
  });
  it('finds the header under the bank title rows', () => {
    const t = parseCsv('Banque Example\nAccount,1234\n\nDate,Description,Debit,Credit\n05/12/2026,Coffee,45.00,\n');
    expect(findHeader(t)).toBe(2);
  });
});

describe('values', () => {
  it('parses amounts into minor units', () => {
    expect(parseAmount('1,234.50')).toBe(123450);
    expect(parseAmount('1.234,50')).toBe(123450);
    expect(parseAmount('(250.00)')).toBe(-25000);
    expect(parseAmount('−250')).toBe(-25000);
    expect(parseAmount('250.00-')).toBe(-25000);
    expect(parseAmount('EGP 1,250')).toBe(125000);
    expect(parseAmount('٢٥٠٫٥ جنيه')).toBe(25050);
    expect(parseAmount('300.00 DR')).toBe(-30000);
    expect(parseAmount('300.00 CR')).toBe(30000);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
  it('parses dates', () => {
    expect(parseDate('05/12/2026')).toBe('2026-12-05');
    expect(parseDate('5-12-26')).toBe('2026-12-05');
    expect(parseDate('2026-12-05 14:20')).toBe('2026-12-05');
    expect(parseDate('05-Dec-26')).toBe('2026-12-05');
    expect(parseDate('05 Dec 2026')).toBe('2026-12-05');
    expect(parseDate('Dec 5, 2026')).toBe('2026-12-05');
    expect(parseDate('٠٥/١٢/٢٠٢٦')).toBe('2026-12-05');
    expect(parseDate('05 ديسمبر 2026')).toBe('2026-12-05');
    expect(parseDate('46361')).toBe('2026-12-05'); // Excel day number
    expect(parseDate('12/05/2026', false)).toBe('2026-12-05');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('Opening balance')).toBeNull();
  });
});

describe('toRows', () => {
  it('reads debit/credit rows and skips balances and totals', () => {
    const t = parseCsv(
      [
        'Date,Description,Debit,Credit,Balance',
        '01/12/2026,Opening balance,,,10000.00',
        '02/12/2026,POS CARREFOUR MAADI,"1,250.00",,8750.00',
        '03/12/2026,SALARY DEC,,"15,000.00",23750.00',
        '04/12/2026,  UBER   TRIP ,60.00,,23690.00',
        ',Total,"1,310.00","15,000.00",',
      ].join('\n'),
    );
    const { rows, skipped } = toRows(t, guessColumns(t[0]), 0);
    expect(rows).toEqual([
      { date: '2026-12-02', description: 'POS CARREFOUR MAADI', amount: 125000, kind: 'expense' },
      { date: '2026-12-03', description: 'SALARY DEC', amount: 1500000, kind: 'income' },
      { date: '2026-12-04', description: 'UBER TRIP', amount: 6000, kind: 'expense' },
    ]);
    expect(skipped).toBe(2);
  });
  it('reads a signed amount column and month-first dates', () => {
    const t = parseCsv('Date,Details,Amount\n12/05/2026,Coffee,-45.00\n12/13/2026,Refund,20.00\n');
    expect(toRows(t, guessColumns(t[0]), 0).rows).toEqual([
      { date: '2026-12-05', description: 'Coffee', amount: 4500, kind: 'expense' },
      { date: '2026-12-13', description: 'Refund', amount: 2000, kind: 'income' },
    ]);
  });
});

describe('import keys', () => {
  const row = { date: '2026-12-05', description: 'Coffee  Shop', amount: 4500, kind: 'expense' as const };
  it('are stable, valid ids, and tell identical rows apart', () => {
    expect(importKey(row, 0)).toBe(importKey({ ...row, description: 'coffee shop' }, 0));
    expect(importKey(row, 0)).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    const keys = importKeys([row, row, { ...row, amount: 4600 }]);
    expect(new Set(keys).size).toBe(3);
    expect(importKeys([row, row])).toEqual(keys.slice(0, 2));
  });
});

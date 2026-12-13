/**
 * 5.6.0 typed entry: "250 coffee", "coffee 250 yesterday", "١٥٠ مواصلات امبارح". Pure, unit-tested.
 * Finds the amount (Arabic digits, 1,250.50, 1.5k), a day word, and keeps the rest as the description.
 * The category comes from the words (a category's name), then from what this text was filed under before.
 * Money in minor units.
 */
import { plusDays } from './wishes';

export interface QuickEntry {
  amount: number | null;
  description: string;
  /** YYYY-MM-DD, or null when no day word was typed (the form keeps its own date). */
  date: string | null;
  categoryId: number | null;
}
export interface CategoryRef { id: number; name: string }
export interface PastText { description: string; categoryId: number }

const DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٫': '.', '٬': ',', '،': ',',
};
const westernDigits = (s: string) => s.replace(/[٠-٩۰-۹٫٬،]/g, (c) => DIGITS[c] ?? c);

/** Lower case, Western digits, and the Arabic letters people type in more than one way made the same. */
export function normText(s: string): string {
  return westernDigits(s)
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '') // tashkeel and tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

// Day words (already normalised: ة→ه, أ→ا), longest phrases first. Value: days from today.
const DAY_WORDS: [string, number][] = [
  ['day before yesterday', -2], ['اول امبارح', -2], ['اول امس', -2],
  ['yesterday', -1], ['yday', -1], ['امبارح', -1], ['امس', -1], ['البارح', -1],
  ['today', 0], ['النهارده', 0], ['النهارد', 0], ['انهارده', 0], ['اليوم', 0],
  // Not "غدا": in Egyptian Arabic it is lunch, far more often than "tomorrow".
  ['tomorrow', 1], ['tmrw', 1], ['بكره', 1], ['بكرا', 1],
];
// Weekdays, Sunday = 0 as Date.getDay(): that day this week, or the last one before today.
const WEEKDAYS: [string, number][] = [
  ['sunday', 0], ['sun', 0], ['الحد', 0], ['الاحد', 0],
  ['monday', 1], ['mon', 1], ['الاتنين', 1], ['الاثنين', 1],
  ['tuesday', 2], ['tue', 2], ['tues', 2], ['التلات', 2], ['الثلاثاء', 2], ['التلاتاء', 2],
  ['wednesday', 3], ['wed', 3], ['الاربع', 3], ['الاربعاء', 3],
  ['thursday', 4], ['thu', 4], ['thurs', 4], ['الخميس', 4],
  ['friday', 5], ['fri', 5], ['الجمعه', 5],
  ['saturday', 6], ['sat', 6], ['السبت', 6],
];
const CURRENCY = new Set(['egp', 'le', 'l.e', 'l.e.', 'pound', 'pounds', 'جنيه', 'جنيها', 'جنيهات', 'جنيه.', 'ج.م', 'ج.م.', 'ج']);
// Little words left at the edges once the amount and the day are gone ("250 for coffee", "على الغدا").
const EDGE = new Set(['for', 'on', 'at', 'in', 'عشان', 'علشان', 'على', 'علي', 'في']);

/** Finds a phrase (one or more normalised words) in the words; returns where, or -1. */
function find(norm: string[], phrase: string): number {
  const p = phrase.split(' ');
  for (let i = 0; i + p.length <= norm.length; i++) if (p.every((w, j) => norm[i + j] === w)) return i;
  return -1;
}

/** The first number among the words, in minor units ("1,250.50", "1.5k", "2k"), and which word it was. */
function takeAmount(words: string[]): { amount: number | null; at: number } {
  for (let i = 0; i < words.length; i++) {
    const m = westernDigits(words[i]).match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(k)?$/i);
    if (!m) continue;
    let minor = Number(m[1].replace(/,/g, '')) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0);
    if (m[3]) minor *= 1000;
    if (minor > 0 && minor <= 1e13) return { amount: minor, at: i };
  }
  return { amount: null, at: -1 };
}

export function parseQuickEntry(text: string, today: string, categories: CategoryRef[], history: PastText[] = []): QuickEntry {
  // "250egp" / "250ج" → two words, so the number stands alone.
  const words = text.replace(/(\d)(?![kK](?:\s|$))([^\d\s.,٫٬])/g, '$1 $2').split(/\s+/).filter(Boolean);
  const { amount, at } = takeAmount(words);
  if (at >= 0) words.splice(at, 1);

  let date: string | null = null;
  const tryWords = (list: [string, number][], toDate: (v: number) => string) => {
    for (const [phrase, v] of list) {
      const i = find(words.map(normText), phrase);
      if (i >= 0) {
        words.splice(i, phrase.split(' ').length);
        date = toDate(v);
        return true;
      }
    }
    return false;
  };
  if (!tryWords(DAY_WORDS, (d) => plusDays(today, d))) {
    const [y, m, d] = today.split('-').map(Number);
    const now = new Date(y, m - 1, d).getDay();
    tryWords(WEEKDAYS, (day) => plusDays(today, -((now - day + 7) % 7)));
  }

  let rest = words.filter((w) => !CURRENCY.has(normText(w)));
  while (rest.length && EDGE.has(normText(rest[0]))) rest = rest.slice(1);
  while (rest.length && EDGE.has(normText(rest[rest.length - 1]))) rest = rest.slice(0, -1);
  let description = rest.join(' ');

  // Category: a category's name among the words (longest name first, so "Eating out" beats "Eating"), then history.
  const key = normText(description);
  let categoryId: number | null = null;
  const byLength = [...categories].sort((a, b) => normText(b.name).length - normText(a.name).length);
  for (const c of byLength) {
    const name = normText(c.name);
    if (name && ` ${key} `.includes(` ${name} `)) {
      categoryId = c.id;
      if (key === name) description = ''; // "250 food": the category says it all
      break;
    }
  }
  if (categoryId === null && key) {
    const known = new Set(categories.map((c) => c.id));
    const hit = history.find((h) => normText(h.description) === key && known.has(h.categoryId));
    if (hit) categoryId = hit.categoryId;
  }
  return { amount, description, date, categoryId };
}

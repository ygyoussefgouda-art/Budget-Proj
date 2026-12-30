// @ts-expect-error the web project has no Node types, and Vitest hands styles over empty
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** 6.1.8 (owner: "one set of sizes"): the app had 28 text sizes, 12 corners and 12 icon sizes. New ones pick from these. */
const css: string = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const code = Object.values(import.meta.glob<string>('./**/*.tsx', { query: '?raw', import: 'default', eager: true })).join('');
const odd = (text: string, find: RegExp, ok: number[]) => [...text.matchAll(find)].flatMap((m) => (m[1].match(/[\d.]+(?=px|$)/g) ?? []).map(Number)).filter((n) => !ok.includes(n));

it('text, corners and icons keep to one set of sizes', () => {
  expect(css.length).toBeGreaterThan(50_000);
  // 88 is the year on the first card of the year in review
  expect([...new Set(odd(css, /font-size: ([\d.]+px)/g, [12, 13, 14, 16, 18, 22, 28, 34, 46, 88]))]).toEqual([]);
  expect([...new Set(odd(css, /radius: ([^;}]+)/g, [0, 8, 12, 16, 20, 99]))]).toEqual([]);
  // 10 is the tick inside a 14px dot; from 28 up they are pictures, not icons
  expect([...new Set(odd(code, /\bsize=\{(\d+)\}/g, [10, 16, 18, 22, 26]))].filter((n) => n < 28)).toEqual([]);
});

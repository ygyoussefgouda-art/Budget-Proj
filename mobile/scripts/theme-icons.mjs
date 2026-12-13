// 3.5.0: one Android launcher icon per theme (owner: "the icons should match every theme"). Renders the Masrofy
// wallet mark (web/public/icon.svg) in each theme's colours into the app's mipmaps: an adaptive background and
// foreground (108dp, art inside the safe zone) plus the legacy square and round icons (48dp) for Android 7.
// Racing Green is default (the app's own ic_launcher; 5.5.0 adds its stripes). 3.6.9: the Aero themes (and their glow/shadow options) are gone. Run from the repo root (uses e2e's Playwright):
//   node mobile/scripts/theme-icons.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const require = createRequire(path.join(root, 'e2e', 'package.json'));
const { chromium } = require('@playwright/test');
const res = path.join(root, 'mobile', 'android', 'app', 'src', 'main', 'res');

// The wallet paths from icon.svg (its inner viewBox).
const icon = readFileSync(path.join(root, 'web', 'public', 'icon.svg'), 'utf8');
const paths = [...icon.matchAll(/<path d="([^"]+)"\/>/g)].map((m) => m[1]);
const VB = { x: 285.83, y: 0, w: 360.85, h: 341.41 };

/** A radial background with three tide lines (the Home band's) in the theme's second colour. `adaptive`: the 108dp
 *  layer, where only the middle ~66dp shows, so the lines are drawn inside that zone. */
const tide = (id, stops, line) => (s, adaptive) => {
  const o = adaptive ? 0.17 : 0, k = adaptive ? 0.66 : 1;
  const p = (u) => (s * (o + u * k)).toFixed(1);
  const w = (u) => (s * u * k).toFixed(2);
  return `<defs><radialGradient id="${id}" cx="42%" cy="40%" r="75%"><stop offset="0" stop-color="${stops[0]}"/><stop offset=".68" stop-color="${stops[1]}"/><stop offset="1" stop-color="${stops[2]}"/></radialGradient></defs>` +
    `<rect width="${s}" height="${s}" fill="url(#${id})"/>` +
    `<g fill="none" stroke="${line}" stroke-linecap="round">` +
    `<path d="M${p(0.5)} ${p(-0.04)} C${p(0.68)} ${p(0.14)} ${p(0.8)} ${p(0.22)} ${p(1.04)} ${p(0.2)}" stroke-width="${w(0.022)}" opacity=".82"/>` +
    `<path d="M${p(0.36)} ${p(-0.04)} C${p(0.6)} ${p(0.22)} ${p(0.76)} ${p(0.34)} ${p(1.04)} ${p(0.32)}" stroke-width="${w(0.016)}" opacity=".62"/>` +
    `<path d="M${p(-0.04)} ${p(0.78)} C${p(0.16)} ${p(0.72)} ${p(0.3)} ${p(0.82)} ${p(0.42)} ${p(1.04)}" stroke-width="${w(0.019)}" opacity=".72"/>` +
    `</g>`;
};

/** Each theme: background and wallet fill. 5.5.0 (owner): the stripes are in each theme's second colour, drawn thicker (visible, not huge).
 *  `default` is Racing Green, written to the app's own ic_launcher files (also shown by retired launcher entries). */
const THEMES = {
  default: { bg: tide('green', ['#0d5c34', '#004225', '#02331c'], '#8fd8e6'), fill: '#8fb59c' }, // sage wallet, aqua mint lines (5.6.0; were steel)
  // 5.2.0 Cobalt ink: a copper wallet on a pool of cobalt ink (Midnight Ink's alias is retired, see AppIcon.RETIRED)
  sea_glass: { bg: tide('ink', ['#0a3a9e', '#062a7a', '#041d5a'], '#d9a046'), fill: '#e3a07a' }, // 5.5.0 copper-gold lines
  // 5.1.0 khaki on black denim; 5.5.0 indigo lines (the dye)
  denim: { bg: tide('denimbg', ['#1c212b', '#11141a', '#0a0c10'], '#6f86ff'), fill: '#c4ad7f' },
  // 5.4.0 Saffron: a golden wallet on deep saffron; 5.5.0 thread-red lines
  saffron: { bg: tide('spice', ['#9a5308', '#7f4405', '#552d03'], '#ff6a3d'), fill: '#ffcf5c' },
  // 5.2.2 Crimson (deep-red roses): a rose-pink wallet; 5.5.0 rose-leaf lines
  crimson: { bg: tide('rose', ['#a3183a', '#7a0f24', '#4f0816'], '#8ae69b'), fill: '#f4a6b8' },
  // 5.1.0: Espresso is gone; 5.4.0: Aubergine Ink is gone (their aliases are retired, see AppIcon.RETIRED)
};
/** The wallet, `w` wide, centred in a square of side `s`. */
function wallet(t, s, w) {
  const h = (w * VB.h) / VB.w;
  const x = (s - w) / 2, y = (s - h) / 2;
  const shadow = t.shadow ? `<g transform="translate(0 ${s * 0.015})" opacity="0.25"><svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" fill="#003a66">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg></g>` : '';
  return `${shadow}<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" fill="${t.fill}" ${t.glow ? 'filter="url(#glow)"' : ''} overflow="visible">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}
const doc = (t, s, body, clip) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><defs>${t.defs ?? ''}${clip ?? ''}</defs>${body}</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(svg, s, file) {
  await page.setViewportSize({ width: s, height: s });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: s, height: s } });
}
const base = (key) => (key === 'default' ? 'ic_launcher' : `ic_launcher_${key}`);
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// ONLY=<key> renders just one theme (5.2.2), so the other icons are not rewritten.
for (const [key, t] of Object.entries(THEMES).filter(([k]) => !process.env.ONLY || k === process.env.ONLY)) {
  for (const [d, k] of Object.entries(dens)) {
    const dir = path.join(res, `mipmap-${d}`);
    const a = 108 * k, l = 48 * k;
    await png(doc(t, a, t.bg(a, true)), a, path.join(dir, `${base(key)}_background.png`));
    await png(doc(t, a, wallet(t, a, a * 0.42)), a, path.join(dir, `${base(key)}_foreground.png`));
    const sq = `<clipPath id="sq"><rect width="${l}" height="${l}" rx="${l * 0.22}"/></clipPath>`;
    await png(doc(t, l, `<g clip-path="url(#sq)">${t.bg(l)}</g>${wallet(t, l, l * 0.62)}`, sq), l, path.join(dir, `${base(key)}.png`));
    const rd = `<clipPath id="rd"><circle cx="${l / 2}" cy="${l / 2}" r="${l / 2}"/></clipPath>`;
    await png(doc(t, l, `<g clip-path="url(#rd)">${t.bg(l)}</g>${wallet(t, l, l * 0.56)}`, rd), l, path.join(dir, `${base(key)}_round.png`));
  }
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/${base(key)}_background"/>\n    <foreground android:drawable="@mipmap/${base(key)}_foreground"/>\n</adaptive-icon>\n`;
  mkdirSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true });
  writeFileSync(path.join(res, 'mipmap-anydpi-v26', `${base(key)}.xml`), xml);
  writeFileSync(path.join(res, 'mipmap-anydpi-v26', `${base(key)}_round.xml`), xml);
  console.log('wrote', key);
}
await browser.close();

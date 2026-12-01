// 3.5.0: one Android launcher icon per theme (owner: "the icons should match every theme"). Renders the Masrofy
// wallet mark (web/public/icon.svg) in each theme's colours into the app's mipmaps: an adaptive background and
// foreground (108dp, art inside the safe zone) plus the legacy square and round icons (48dp) for Android 7.
// Racing Green keeps the existing ic_launcher. Run from the repo root (uses e2e's Playwright):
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

/** Each theme: background (SVG paint + extra layers), wallet fill, optional glow. */
const THEMES = {
  dark_aero: {
    defs: `<radialGradient id="bgGlow" cx="0.18" cy="0.12" r="0.75"><stop offset="0" stop-color="#0a6f8f"/><stop offset="0.55" stop-color="#05202c"/><stop offset="1" stop-color="#02060a"/></radialGradient>
      <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8f4ff"/><stop offset="0.5" stop-color="#2fcfff"/><stop offset="1" stop-color="#0aa6d8"/></linearGradient>
      <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    bg: (s) => `<rect width="${s}" height="${s}" fill="url(#bgGlow)"/><circle cx="${s * 1.12}" cy="${s * 0.42}" r="${s * 0.62}" fill="none" stroke="#2fcfff" stroke-opacity="0.35" stroke-width="${s * 0.012}"/>`,
    fill: 'url(#fill)', glow: true,
  },
  frutiger_aero: {
    defs: `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fcdf0"/><stop offset="0.6" stop-color="#e0f6ff"/><stop offset="1" stop-color="#a8e8b4"/></linearGradient>
      <radialGradient id="sun" cx="0.85" cy="0.08" r="0.45"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
      <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6db8ec"/><stop offset="0.49" stop-color="#1272bd"/><stop offset="0.5" stop-color="#075596"/><stop offset="1" stop-color="#1a86d4"/></linearGradient>`,
    bg: (s) => `<rect width="${s}" height="${s}" fill="url(#sky)"/><rect width="${s}" height="${s}" fill="url(#sun)"/>`,
    fill: 'url(#fill)', shadow: true,
  },
  midnight_ink: { bg: (s) => `<rect width="${s}" height="${s}" fill="#1c3150"/>`, fill: '#9cbcf0' },
  velvet: { bg: (s) => `<rect width="${s}" height="${s}" fill="#4a2c45"/>`, fill: '#d4b3cb' },
  graphite: { bg: (s) => `<rect width="${s}" height="${s}" fill="#2e3a40"/>`, fill: '#b5c3ca' },
  espresso: { bg: (s) => `<rect width="${s}" height="${s}" fill="#3f2f22"/>`, fill: '#dcc8a4' },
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
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [key, t] of Object.entries(THEMES)) {
  for (const [d, k] of Object.entries(dens)) {
    const dir = path.join(res, `mipmap-${d}`);
    const a = 108 * k, l = 48 * k;
    await png(doc(t, a, t.bg(a)), a, path.join(dir, `ic_launcher_${key}_background.png`));
    await png(doc(t, a, wallet(t, a, a * 0.42)), a, path.join(dir, `ic_launcher_${key}_foreground.png`));
    const sq = `<clipPath id="sq"><rect width="${l}" height="${l}" rx="${l * 0.22}"/></clipPath>`;
    await png(doc(t, l, `<g clip-path="url(#sq)">${t.bg(l)}</g>${wallet(t, l, l * 0.62)}`, sq), l, path.join(dir, `ic_launcher_${key}.png`));
    const rd = `<clipPath id="rd"><circle cx="${l / 2}" cy="${l / 2}" r="${l / 2}"/></clipPath>`;
    await png(doc(t, l, `<g clip-path="url(#rd)">${t.bg(l)}</g>${wallet(t, l, l * 0.56)}`, rd), l, path.join(dir, `ic_launcher_${key}_round.png`));
  }
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/ic_launcher_${key}_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_${key}_foreground"/>\n</adaptive-icon>\n`;
  mkdirSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true });
  writeFileSync(path.join(res, 'mipmap-anydpi-v26', `ic_launcher_${key}.xml`), xml);
  writeFileSync(path.join(res, 'mipmap-anydpi-v26', `ic_launcher_${key}_round.xml`), xml);
  console.log('wrote', key);
}
await browser.close();

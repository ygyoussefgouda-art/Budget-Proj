// Renders the Masrofy mark (2.4.2: the owner's wallet with a rising arrow, scripts/mark.mjs) into every icon
// the app ships besides the launcher icons: web PWA icons, the Orion store icon and the Android splash tile.
// The launcher icons, one per theme, come from mobile/scripts/theme-icons.mjs. web/public/icon.svg is edited by hand.
//   node scripts/make-icons.mjs        (from the repo root; uses e2e's Playwright Chromium)
// 6.1.0 (owner: "match the new colours"): the tan wallet on racing green, the default theme's pair. (2.8.0–6.0.0 were
// sage on green; 2.4.2–2.7.0 the dark wallet on lime, too close to inDrive's brand.)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARK_PATHS, MARK_VIEWBOX } from './mark.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'e2e', 'package.json'));
const { chromium } = require('@playwright/test');

const GREEN = '#0a4a2a'; // racing green, the primary
const TAN = '#dc9a62'; // tan leather, the secondary (the mark)
const [, , vbW, vbH] = MARK_VIEWBOX.split(' ').map(Number);

/**
 * w×h image; `shape` = background: 'rounded' | 'square' | 'circle' | 'none'; `scale` = mark width as a share of the
 * shorter side; `bg`/`fg` = background and mark colours.
 */
function svg(w, h, shape, scale, bg = GREEN, fg = TAN) {
  const mw = Math.min(w, h) * scale;
  const mh = (mw * vbH) / vbW;
  const back =
    shape === 'none' ? '' :
    shape === 'circle' ? `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 2}" fill="${bg}"/>` :
    `<rect width="${w}" height="${h}" rx="${shape === 'rounded' ? Math.min(w, h) * 0.22 : 0}" fill="${bg}"/>`;
  const mark = MARK_PATHS.map((d) => `<path fill="${fg}" d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${back}<svg x="${(w - mw) / 2}" y="${(h - mh) / 2}" width="${mw}" height="${mh}" viewBox="${MARK_VIEWBOX}">${mark}</svg></svg>`;
}

const web = path.join(root, 'web', 'public');
const res = path.join(root, 'mobile', 'android', 'app', 'src', 'main', 'res');
const jobs = [
  [path.join(web, 'icon-192.png'), 192, 192, 'rounded', 0.62],
  [path.join(web, 'icon-512.png'), 512, 512, 'rounded', 0.62],
  // maskable: full bleed, mark inside the 80% safe circle
  [path.join(web, 'icon-maskable-512.png'), 512, 512, 'square', 0.5],
  // Orion Store listing (docs/store/icon-512.png is the raw URL in the submission)
  [path.join(root, 'docs', 'store', 'icon-512.png'), 512, 512, 'rounded', 0.62],
];
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// After 3.6.9 (owner picked splash "B · Theme tile"): the Android splash is drawable/splash.xml, the colour in values/splash.xml with
// this 80dp tile centred (the same tile as the web loading screen). The old full-screen splash.png bitmaps stretched on
// tall phones and are gone.
for (const [d, k] of Object.entries(dens)) jobs.push([path.join(res, `drawable-${d}`, 'splash_tile.png'), 80 * k, 80 * k, 'rounded', 0.62]);

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, w, h, shape, scale, bg, fg] of jobs) {
  await page.setViewportSize({ width: Math.round(w), height: Math.round(h) });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(Math.round(w), Math.round(h), shape, scale, bg, fg)}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: Math.round(w), height: Math.round(h) } });
}
await browser.close();
console.log(`wrote ${jobs.length} icons`);

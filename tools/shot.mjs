/**
 * tools/shot.mjs — one screenshot, for judging the render.
 *
 *   node tools/shot.mjs [path] [name] [width] [height] [wait-ms]
 *
 * Examples
 *   node tools/shot.mjs "" bloom 1280 900
 *   node tools/shot.mjs "" bloom-m 390 844 9000
 *
 * Dev-only. Needs a server on :4173 and playwright-core.
 */

import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.env.BLOOM_URL || 'http://127.0.0.1:4173/';
const OUT = process.env.SHOT_DIR || join(tmpdir(), 'opencode', 'bloom-shots');
const CHROME =
  process.env.CHROME_PATH ||
  'C:/Users/aksha/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';

const [, , path = '', name = 'shot', width = '1280', height = '900', wait = '9000'] =
  process.argv;

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({
  viewport: { width: +width, height: +height },
  deviceScaleFactor: +width < 600 ? 2 : 1,
});

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(+wait);

const stats = await page.evaluate(() => window.__bloom?.stats?.() ?? null);

const file = join(OUT, `${name}.png`);
await page.screenshot({ path: file });

console.log(file);
console.log(JSON.stringify({ stats, errors }, null, 2));

await browser.close();

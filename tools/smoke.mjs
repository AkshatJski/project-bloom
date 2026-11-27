/**
 * tools/smoke.mjs — browser smoke test.
 * Needs: server on :4173, playwright-core, Chromium.
 *   node tools/smoke.mjs
 */
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME_PATH
  || 'C:/Users/aksha/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
const BASE = process.env.BLOOM_URL || 'http://127.0.0.1:4173/';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
  console.log('ok', msg);
}

const browser = await chromium.launch({ executablePath: CHROME });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(8500);

  const st = await page.evaluate(() => window.__bloom?.stats?.());
  assert(st && st.progress === 1, 'bloom completes');
  assert(st.open === 19, '19 flowers open');
  assert(st.letters > 1000, `letters > 1000 (${st.letters})`);
  assert(st.fps > 20, `fps > 20 (${st.fps})`);

  await page.click('#mode-btn');
  await page.waitForTimeout(9000);
  const rose = await page.evaluate(() => ({ mode: window.__bloom.scene.mode, ...window.__bloom.stats() }));
  assert(rose.mode === 'rose' && rose.open === 19, 'rose mode blooms');

  await page.click('#code-toggle');
  await page.waitForTimeout(400);
  const open = await page.$eval('#panel', e => e.classList.contains('is-open'));
  assert(open, 'code panel toggles');

  assert(errs.length === 0, `no console/page errors (${errs.join('; ')})`);
  console.log('\nsmoke passed');
} finally {
  await browser.close();
}

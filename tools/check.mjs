/**
 * tools/check.mjs — fast static sanity checks (no browser).
 *   node tools/check.mjs
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const mustExist = [
  'index.html', 'css/ascii.css',
  'js/config.js', 'js/rng.js', 'js/cloud.js', 'js/flowers.js',
  'js/bouquet.js', 'js/ascii.js', 'js/scene.js', 'js/panel.js', 'js/main.js',
];

let fail = 0;
for (const f of mustExist) {
  try { readFileSync(f); console.log('ok', f); }
  catch { console.error('MISS', f); fail++; }
}

const html = readFileSync('index.html', 'utf8');
for (const id of ['stage-canvas','headline','dedication','who','mode-btn','save-btn','replay-btn','code-toggle','panel','code-body','s-letters','s-fps']) {
  if (!html.includes(`id="${id}"`)) { console.error('MISS id', id); fail++; }
}

const jsFiles = mustExist.filter(f => f.endsWith('.js'));
for (const f of jsFiles) {
  try { execSync(`node --check "${f}"`, { stdio: 'pipe' }); console.log('syntax', f); }
  catch (e) { console.error('SYNTAX', f, e.stderr?.toString() || e.message); fail++; }
}

if (fail) { console.error(`\n${fail} problem(s)`); process.exit(1); }
console.log('\ncheck passed');

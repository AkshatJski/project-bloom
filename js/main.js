/**
 * main.js — boot.
 *
 * Owns the single requestAnimationFrame loop, the HUD, the buttons, and the
 * adaptive quality switch. Nothing else in the project schedules a frame.
 *
 * Why one loop: a page with a canvas, a starfield and a code panel that each
 * ran their own timer would still burn a phone battery while the bouquet sits
 * still. Here everything is derived from one `dt`, and the loop stops dead
 * when the tab is hidden.
 */

import { CONFIG } from './config.js';
import { Scene } from './scene.js';
import { CodePanel } from './panel.js';

const $ = (id) => document.getElementById(id);

const canvas = $('stage-canvas');
const stage = $('stage');

/* ──────────────────────────────────────────────────────────── text */

const name = (CONFIG.name || '').trim();

$('headline').textContent = CONFIG.headline;

if (name) {
  const who = $('who');
  who.textContent = name;
  who.hidden = false;
}

$('dedication').textContent = CONFIG.dedication;

if (CONFIG.handle) $('handle').textContent = CONFIG.handle;
else $('handle').hidden = true;

document.title = name ? `${CONFIG.dedication} · ${name}` : CONFIG.dedication;

/* ──────────────────────────────────────────────────────────── scene */

const scene = new Scene(canvas, CONFIG);

const panel = new CodePanel({
  panel: $('panel'),
  body: $('code-body'),
  fileLabel: $('panel-file'),
  fpsLabel: $('panel-fps'),
  source: 'js/ascii.js',
  signature: 'drawPoints(cloud, flowers, cam)',
});

/* ──────────────────────────────────────────────────────────── hud */

const NOUN = { lily: 'lilies', rose: 'roses' };
const nf = new Intl.NumberFormat('en-US');

let letters = 0;
let fps = 0;
let hudClock = 0;

function paintHud() {
  const total = scene.flowers.filter((f) => !f.static).length;
  $('s-open').textContent = `${NOUN[scene.mode]} open ${scene.openCount}/${total}`;
  $('s-petals').textContent = `petals falling ${scene.petals.length}`;
  $('s-letters').textContent = `letters ${nf.format(letters)}`;
  $('s-fps').textContent = `${Math.round(fps)} fps`;
  panel.setFps(fps);
}

/* ──────────────────────────────────────────────────────────── loop */

let raf = 0;
let last = 0;
let fpsAccum = 0;
let fpsFrames = 0;

const durations = [];
let degraded = 0;

function frame(now) {
  raf = requestAnimationFrame(frame);

  if (!last) last = now;
  const dt = Math.min(0.06, (now - last) / 1000);
  last = now;
  if (dt <= 0) return;

  scene.update(dt);
  letters = scene.render();

  // ── frame rate
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    fps = fpsFrames / fpsAccum;
    fpsAccum = 0;
    fpsFrames = 0;
  }

  // ── adaptive quality: a coarser grid beats a stuttering one
  if (degraded < 3) {
    durations.push(dt);
    if (durations.length >= 70) {
      const mean = durations.reduce((a, b) => a + b, 0) / durations.length;
      durations.length = 0;
      if (mean > 0.042) {
        degraded++;
        scene.grid.cells = Math.round(scene.grid.cells * 0.8);
        scene.resize();
      }
    }
  }

  hudClock += dt;
  if (hudClock > 0.2) {
    hudClock = 0;
    paintHud();
  }
}

/* ──────────────────────────────────────────────────────────── controls */

function setMode(mode) {
  scene.setMode(mode);
  $('mode-val').textContent = mode;
  const next = mode === 'lily' ? 'roses' : 'lilies';
  $('mode-btn').setAttribute('aria-label', `Switch to ${next}`);
  paintHud();
}

$('mode-btn').addEventListener('click', () => {
  setMode(scene.mode === 'lily' ? 'rose' : 'lily');
});

$('replay-btn').addEventListener('click', () => scene.restart());

$('save-btn').addEventListener('click', () => {
  const text = scene.grid.toText();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bouquet.txt';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});

$('save-img').addEventListener('click', () => {
  // The stage canvas is transparent (the black comes from the page CSS), so
  // a raw toDataURL would download a see-through image. Composite it onto
  // black first — the PNG then matches exactly what is on screen.
  const src = scene.canvas;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, 0);

  const a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = 'bouquet.png';
  document.body.append(a);
  a.click();
  a.remove();
});

const codeBtn = $('code-toggle');

function toggleCode(force) {
  const open = panel.toggle(force);
  codeBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  codeBtn.setAttribute('aria-label', open ? 'Hide the source code' : 'Show the source code');
}

codeBtn.addEventListener('click', () => toggleCode());

/* ──────────────────────────────────────────────────────────── the wish */

const wishBtn = $('wish-btn');
const wishLabel = $('wish-label');
const noteBtn = $('note-btn');
const noteEl = $('note');

if (CONFIG.wishLabel) wishLabel.textContent = CONFIG.wishLabel;

function showNote() {
  const note = CONFIG.note || {};
  const paragraphs = (note.paragraphs || []).filter((p) => p && p.trim());

  // A note with nothing in it should not open an empty card.
  if (!paragraphs.length || paragraphs[0].startsWith('PLACEHOLDER')) return;

  const body = $('note-body');
  body.replaceChildren();
  for (const text of paragraphs) {
    const p = document.createElement('p');
    p.textContent = text;
    body.append(p);
  }

  noteEl.hidden = false;
  $('note-close').focus();
}

function blow() {
  if (!scene.blowCandles()) return;
  wishBtn.disabled = true;
  wishBtn.setAttribute('aria-disabled', 'true');
  wishLabel.textContent = 'wish sent';
  setTimeout(showNote, 1500);
}

wishBtn.addEventListener('click', blow);
noteBtn.addEventListener('click', showNote);

$('note-close').addEventListener('click', () => {
  noteEl.hidden = true;
  wishBtn.focus();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !noteEl.hidden) {
    noteEl.hidden = true;
    wishBtn.focus();
  }
});

/* a tap on the bouquet replays it, but only once it has finished blooming */
canvas.addEventListener('click', () => {
  if (scene.progress > 0.995) scene.restart();
});

/* keyboard: space / m / c, but never while a button has focus */
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'PRE') return;

  if (e.key === ' ') {
    e.preventDefault();
    scene.restart();
  } else if (e.key === 'm' || e.key === 'M') {
    setMode(scene.mode === 'lily' ? 'rose' : 'lily');
  } else if (e.key === 'c' || e.key === 'C') {
    toggleCode();
  } else if (e.key === 'w' || e.key === 'W') {
    blow();
  }
});

/* ──────────────────────────────────────────────────────────── resize */

let resizeTimer = 0;
const observer = new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    scene.resize();
    paintHud();
  }, 120);
});
observer.observe(stage);

/* ──────────────────────────────────────────────────────────── motion */

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

function applyMotion() {
  scene.reduced = motionQuery.matches;
  document.documentElement.dataset.motion = scene.reduced ? 'calm' : 'full';
  scene.restart();
}

applyMotion();
motionQuery.addEventListener('change', applyMotion);

/* ──────────────────────────────────────────────────────────── visibility */

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else if (!raf) {
    last = 0;
    raf = requestAnimationFrame(frame);
  }
});

/* ──────────────────────────────────────────────────────────── go */

if (CONFIG.codeOpen) toggleCode(true);

paintHud();
raf = requestAnimationFrame(frame);

/* a handle for the smoke test and for anyone curious in the console */
window.__bloom = {
  config: CONFIG,
  scene,
  grid: scene.grid,
  replay: () => scene.restart(),
  setMode,
  toggleCode,
  blow,
  stats: () => ({
    letters, fps, open: scene.openCount, progress: scene.progress,
    candles: scene.candleLife.filter((v) => v > 0.02).length,
    titleCells: scene.titleCells.length,
  }),
};

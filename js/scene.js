/**
 * scene.js — the growth timeline and everything that is not a flower.
 *
 * The bloom is a pure function of one clock. Nothing is animated by CSS, no
 * timer fires per flower, and no state is carried between frames except the
 * clock itself:
 *
 *     stem   grows   t0 ────────────── t1
 *     bud    swells         t2 ───── t3
 *     petals open                 t4 ────────── t5
 *
 * Each of the 19 flowers is given its own t0..t5, offset by how far it sits
 * from the centre of the bouquet, so the bloom ripples outward instead of
 * all nineteen snapping open on the same frame.
 *
 * Because every value is derived from `t`, the whole thing is scrubbable,
 * restartable and reproducible — and `prefers-reduced-motion` simply starts
 * the clock at the end.
 */

import { buildBouquet } from './bouquet.js';
import { buildCake } from './cake.js';
import { buildTitleMask } from './title.js';
import { GlyphGrid, RAMP } from './ascii.js';
import { mulberry32 } from './rng.js';

const TAU = Math.PI * 2;

/** The timeline's natural length in seconds; bloomSeconds scales it. */
const TIMELINE = 5.8;

const VIEW_W = 2.9;
const VIEW_H = 2.05;

/**
 * The vertical extent of the whole scene, in world units, with the depth of
 * the thing at each end. The cake is much nearer the camera than the flowers,
 * so its screen size is compressed differently — hence the perspective factor
 * here rather than a plain world height.
 */
const EXT = {
  topY: 0.99, topZ: -0.20,    // tallest flower head
  botY: -1.67, botZ: -0.60,   // the front lip of the cake's plate
};

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v) => 1 - Math.pow(1 - v, 3);
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

export class Scene {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.grid = new GlyphGrid(canvas, config.grid);

    this.mode = config.mode;
    this.t = 0;
    this.time = 0;
    this.reduced = false;
    this.petals = [];
    this.petalClock = 0;
    this.confetti = [];
    this.rnd = mulberry32(0x9e3779b9);

    this.cam = { ppu: 200, cx: 0, cy: 0, yaw: 0, pitch: 0 };
    this.stars = [];
    this.sparkles = [];

    // The cake is built once: it does not change with the bouquet mode.
    this.cake = null;
    this.candles = [];
    this.candleLife = [];
    this.smoke = [];
    this.blown = false;
    this.blowAt = -1;
    this.titleCells = new Int32Array(0);

    this.load(this.mode);
    this.resize();
  }

  /* ────────────────────────────────────────────────────────── the title */

  buildTitle() {
    const name = (this.config.name || '').trim().toUpperCase();
    const top = (this.config.titleTop || 'HAPPY BIRTHDAY').toUpperCase();

    // Two lines so each word can be bigger and read clearly instead of one
    // cramped string. "HAPPY BIRTHDAY" sits above, "HIMADRI" below it — both
    // behind the flowers, plotted before the bouquet so the flowers overwrite
    // anything they cover.
    const lines = [{
      text: top,
      size: 0.105,
      center: 0.105,
      maxWidth: 0.92,
    }];
    if (name) {
      lines.push({
        text: name,
        size: 0.185,
        center: 0.285,
        maxWidth: 0.92,
      });
    }

    this.titleCells = buildTitleMask({
      cols: this.grid.cols,
      rows: this.grid.rows,
      lines,
    });
  }

  /* ────────────────────────────────────────────────────────── construction */

  load(mode) {
    this.mode = mode;
    this.bouquet = buildBouquet(mode, this.config);
    this.flowers = this.bouquet.flowers;

    // Extra palette slots, appended after the flower materials:
    //   [ sky ×3 ][ title rose, title cream ][ cake… ][ confetti ×6 ]
    const B = this.bouquet.colours.length;
    const sky = ['#ffffff', '#cfe0ff', '#ffe9cf'];
    const confetti = ['#ff5f8f', '#ffd166', '#7ee0a1', '#8ab6ff', '#c99bff', '#fff4e0'];
    this.skyStart = B;
    this.titleRose = B + 3;
    this.titleCream = B + 4;

    // Rebuilt with every mode because the cake's palette slots are offset by
    // however many materials the current bouquet uses (lily and rose differ).
    this.cake = buildCake(B + 5);
    this.candles = this.cake.candles;
    this.candleLife = this.candles.map(() => 1);
    this.confettiStart = B + 5 + this.cake.colours.length;
    this.smoke.length = 0;
    this.confetti.length = 0;
    this.blown = false;
    this.blowAt = -1;

    this.grid.setPalette([
      ...this.bouquet.colours, ...sky, '#f7c3d4', '#e8e2d6',
      ...this.cake.colours, ...confetti,
    ]);

    this.t = 0;
    this.time = 0;
    this.petals.length = 0;
    this.petalClock = 0;
    this.applyTimeline();
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.load(mode);
    this.makeStars();
  }

  restart() {
    this.t = 0;
    this.petals.length = 0;
    this.petalClock = 0;
    this.applyTimeline();
  }

  /* ─────────────────────────────────────────────────────────────── layout */

  resize() {
    this.grid.resize();

    const cssW = this.canvas.clientWidth || window.innerWidth;
    const cssH = this.canvas.clientHeight || window.innerHeight;

    // The canvas already sits above the HUD, so the only thing to dodge is
    // the lettering at the top. Fit the *whole* scene — flowers and cake —
    // into what is left, using each end's real perspective factor.
    const top = Math.min(cssH * 0.10, 76);
    const bottom = cssH * 0.025;
    const avail = Math.max(120, cssH - top - bottom);

    const pTop = 3 / (3 + EXT.topZ);
    const pBot = 3 / (3 + EXT.botZ);
    const span = EXT.topY * pTop - EXT.botY * pBot;

    const ppu = Math.min(cssW / VIEW_W, avail / Math.max(0.2, span));
    const usedH = span * ppu;

    this.cam.ppu = ppu;
    this.cam.cx = cssW / 2;
    // Centre in the leftover space when the width is what limits the scale.
    this.cam.cy = top + (avail - usedH) * 0.5 + EXT.topY * pTop * ppu;

    this.makeStars();
    this.buildTitle();
  }

  /**
   * A starfield that costs almost nothing: stars live in character cells, not
   * in world space, so they never enter the z-buffer and never move.
   */
  makeStars() {
    const { cols, rows } = this.grid;
    const rnd = mulberry32(0xc0ffee);

    this.stars = [];
    const count = this.config.stars;
    for (let i = 0; i < count; i++) {
      this.stars.push({
        col: (rnd() * cols) | 0,
        row: (rnd() * rows) | 0,
        glyph: rnd() < 0.72 ? 0 : 6, // mostly dots, some plus signs
        slot: this.skyStart + ((rnd() * 3) | 0),
        base: 1 + ((rnd() * 3) | 0),
        phase: rnd() * TAU,
        speed: 0.5 + rnd() * 1.6,
      });
    }

    this.sparkles = [];
    for (let i = 0; i < this.config.sparkles; i++) {
      this.sparkles.push({
        col: 4 + ((rnd() * (cols - 8)) | 0),
        row: 4 + ((rnd() * (rows - 8)) | 0),
        arm: 1 + ((rnd() * 2) | 0),
        phase: rnd() * TAU,
        speed: 0.3 + rnd() * 0.8,
      });
    }
  }

  /* ────────────────────────────────────────────────────────────── timeline */

  applyTimeline() {
    const speed = TIMELINE / this.config.bloomSeconds;
    const t = this.reduced ? TIMELINE : this.t * speed;

    for (let i = 0; i < this.flowers.length; i++) {
      const f = this.flowers[i];

      if (f.static) {
        f.stem = 1;
        f.fol = clamp01((t - 0.85) / 2.4);
        f.grass = clamp01((t - 0.02) / 1.4);
        f.ribbon = clamp01((t - 1.5) / 1.2);
        continue;
      }

      const d = f.d;
      const t0 = 0.5 + 0.4 * d;
      const t1 = t0 + 1.7;
      const t2 = t1 - 0.10;
      const t3 = t2 + 0.85;
      const t4 = t3 + 0.2 + 0.35 * d;
      const t5 = t4 + 1.9;

      f.stem = easeOut(clamp01((t - t0) / (t1 - t0)));
      f.scale = easeOut(clamp01((t - t2) / (t3 - t2)));
      f.open = easeInOut(clamp01((t - t4) / (t5 - t4)));
    }

    this.progress = clamp01(t / TIMELINE);
    this.openCount = 0;
    for (const f of this.flowers) {
      if (!f.static && f.open > 0.985) this.openCount++;
    }
  }

  /* ──────────────────────────────────────────────────────────────── petals */

  spawnPetal() {
    const open = this.flowers.filter((f) => !f.static && f.open > 0.85);
    if (!open.length) return;
    const r = this.rnd;
    const f = open[(r() * open.length) | 0];
    this.petals.push({
      x: f.x + (r() - 0.5) * 0.55,
      y: f.y + (r() - 0.5) * 0.45,
      z: f.z + 0.12,
      vx: (r() - 0.5) * 0.05,
      vy: -0.09 - r() * 0.10,
      phase: r() * TAU,
      amp: 0.05 + r() * 0.08,
      spin: 0.6 + r() * 1.4,
      life: 0,
      max: 4.5 + r() * 4,
      slot: (r() * 4) | 0,
    });
  }

  updatePetals(dt) {
    if (this.reduced) return;

    this.petalClock += dt;
    if (this.petalClock > 0.22 && this.petals.length < this.config.fallingPetals) {
      this.petalClock = 0;
      this.spawnPetal();
    }

    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      p.life += dt;
      p.y += p.vy * dt;
      p.x += p.vx * dt + Math.sin(this.time * p.spin + p.phase) * p.amp * dt;
      if (p.life > p.max || p.y < -1.6) this.petals.splice(i, 1);
    }
  }

  /* ────────────────────────────────────────────────────────────── confetti */

  /**
   * A burst of confetti at the moment the wish is made. These are world-space
   * points like the petals, so they obey the same camera and are occluded by
   * the cake correctly — no separate 2D particle system needed.
   */
  spawnConfetti() {
    if (this.reduced) return;
    const r = this.rnd;

    // A wide, dense fan: the cake sits in a narrow column, so the confetti
    // only becomes readable once it has travelled past the bouquet into the
    // black either side of it.
    for (let i = 0; i < 240; i++) {
      const a = r() * TAU;
      const speed = 0.55 + r() * 1.05;
      this.confetti.push({
        x: (r() - 0.5) * 0.22,
        y: -0.50 + (r() - 0.5) * 0.12,
        z: -0.90 + (r() - 0.5) * 0.16,
        vx: Math.cos(a) * speed,
        vy: 0.30 + r() * 0.75,
        vz: Math.sin(a) * speed * 0.30,
        life: 0,
        max: 2.1 + r() * 1.5,
        slot: this.confettiStart + ((r() * 6) | 0),
        glyph: r() < 0.5 ? 6 : r() < 0.85 ? 7 : 0, // '+', '*', '.'
      });
    }
  }

  updateConfetti(dt) {
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life += dt;
      c.vy -= 1.7 * dt;   // gravity
      c.vx *= 0.985;      // air drag
      c.vz *= 0.985;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      if (c.life >= c.max || c.y < -1.9) this.confetti.splice(i, 1);
    }
  }

  /* ─────────────────────────────────────────────────────────────── render */

  update(dt) {
    this.time += dt;
    if (!this.reduced) this.t += dt;
    this.applyTimeline();
    this.updatePetals(dt);
    this.updateConfetti(dt);

    // Candles go out one after another, a tenth of a second apart, so the
    // blow reads as a sweep across the cake rather than a switch.
    if (this.blown) {
      for (let i = 0; i < this.candleLife.length; i++) {
        const t = (this.time - this.blowAt - i * 0.10) / 0.28;
        this.candleLife[i] = t <= 0 ? 1 : t >= 1 ? 0 : 1 - t;
      }
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.life += dt;
      s.y += s.vy * dt;
      s.x += s.vx * dt + Math.sin(this.time * 2.2 + s.life * 3) * 0.02 * dt;
      if (s.life >= s.max) this.smoke.splice(i, 1);
    }

    const sway = this.reduced ? 0 : 1;
    this.cam.yaw = Math.sin(this.time * 0.17) * 0.13 * sway;
    this.cam.pitch = Math.sin(this.time * 0.23 + 1.1) * 0.045 * sway;
  }

  drawStars() {
    const g = this.grid;
    const { cols, rows } = g;

    for (const s of this.stars) {
      const tw = Math.sin(this.time * s.speed + s.phase);
      let shade = s.base + (tw > 0.55 ? 2 : tw > -0.2 ? 1 : 0);
      if (shade > 7) shade = 7;
      g.plot(s.col, s.row, s.glyph, s.slot * 8 + shade);
    }

    for (const sp of this.sparkles) {
      const tw = 0.5 + 0.5 * Math.sin(this.time * sp.speed + sp.phase);
      if (tw < 0.25) continue;
      const shade = 2 + Math.round(tw * 5);
      const centre = sp.slot * 8 + Math.min(7, shade + 1);
      const arm = sp.slot * 8 + shade;
      g.plot(sp.col, sp.row, 6, centre);
      for (let d = 1; d <= sp.arm; d++) {
        g.plot(sp.col + d, sp.row, 0, arm);
        g.plot(sp.col - d, sp.row, 0, arm);
        g.plot(sp.col, sp.row + d, 0, arm);
        g.plot(sp.col, sp.row - d, 0, arm);
      }
    }
  }

  drawFalling() {
    const g = this.grid;
    const { ppu, cx, cy, yaw, pitch } = this.cam;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const cpit = Math.cos(pitch), spit = Math.sin(pitch);

    for (const p of this.petals) {
      const fade = 1 - p.life / p.max;
      if (fade <= 0.05) continue;

      const X = p.x * cyaw + p.z * syaw;
      const Z0 = -p.x * syaw + p.z * cyaw;
      const Y = p.y * cpit - Z0 * spit;
      const Z = p.y * spit + Z0 * cpit;

      const persp = 3.0 / (3.0 + Z);
      const sx = cx + X * persp * ppu;
      const sy = cy - Y * persp * ppu;

      const col = ((sx - g.originX) / g.cw) | 0;
      const row = ((sy - g.originY) / g.ch) | 0;

      let shade = Math.round(fade * 7);
      if (shade > 7) shade = 7;
      if (shade < 1) shade = 1;

      g.plotZ(col, row, fade > 0.6 ? 8 : 4, p.slot * 8 + shade, Z);
    }
  }

  drawConfetti() {
    const g = this.grid;
    for (const c of this.confetti) {
      const fade = 1 - c.life / c.max;
      if (fade <= 0.05) continue;

      const p = this.project(c.x, c.y, c.z);
      const col = ((p.sx - g.originX) / g.cw) | 0;
      const row = ((p.sy - g.originY) / g.ch) | 0;

      const shade = Math.max(1, Math.round(fade * 7));
      g.plotZ(col, row, c.glyph, c.slot * 8 + shade, p.z - 0.05);
    }
  }

  /* ───────────────────────────────────────────────────── title & cake */

  /**
   * The lettering behind the bouquet. Plotting (not plotZ) means the flowers
   * drawn afterwards simply overwrite these cells, which is exactly the
   * "words standing behind the flowers" effect.
   */
  drawTitle() {
    const cells = this.titleCells;
    if (!cells.length) return;
    const g = this.grid;
    const cols = g.cols;

    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i];
      const col = idx % cols;
      const row = (idx / cols) | 0;

      // Lighter dither: drop one cell in sixteen so the letters read as
      // solid words instead of a sprinkle of dots.
      if (((col * 5 + row * 11) & 15) === 0) continue;

      // '*' and '+' are dense glyphs, so the lettering stands out against
      // the bouquet behind it.
      const glyph = ((col + row * 3) & 3) === 0 ? 7 : 6;   // '*' or '+'
      const slot = row < g.rows * 0.26 ? this.titleRose : this.titleCream;
      g.plot(col, row, glyph, slot * 8 + 5);
    }
  }

  drawCake() {
    const g = this.grid;
    // One synthetic "flower" that is always fully grown, so the shared
    // projection path can draw the cake without special cases.
    g.drawPoints(this.cake.cloud, [{ static: true, fol: 1, stem: 1, grass: 1, ribbon: 1, scale: 1, open: 1 }], this.cam);
  }

  /** World point → screen cell. The one place the projection is repeated. */
  project(x, y, z) {
    const { ppu, cx, cy, yaw, pitch } = this.cam;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const cpit = Math.cos(pitch), spit = Math.sin(pitch);

    const X = x * cyaw + z * syaw;
    const Z0 = -x * syaw + z * cyaw;
    const Y = y * cpit - Z0 * spit;
    const Z = y * spit + Z0 * cpit;

    const persp = 3 / (3 + Z);
    return { sx: cx + X * persp * ppu, sy: cy - Y * persp * ppu, z: Z };
  }

  drawFlames() {
    const g = this.grid;
    const { flame, core } = this.cake.slots;

    for (let i = 0; i < this.candles.length; i++) {
      const life = this.candleLife[i];
      if (life <= 0.02) continue;

      const c = this.candles[i];
      const t = this.time * 8.5 + i * 2.3;
      const sway = (Math.sin(t) * 0.010 + Math.sin(t * 1.7 + 0.7) * 0.005) * life;
      const height = (0.21 + 0.024 * Math.sin(t * 2.1)) * life;
      const width = 0.078 * life;

      // A teardrop: rows up the flame, columns across it. Sampled densely
      // because one glyph is four pixels wide — a sparse sample would read as
      // a handful of stray characters instead of a flame.
      for (let r = 0; r <= 15; r++) {
        const f = r / 15;
        const w = Math.sin(Math.PI * Math.pow(f, 0.55));
        for (let q = -4; q <= 4; q++) {
          const v = q / 4;
          if (Math.abs(v) > w) continue;

          const p = this.project(
            c.x + sway + v * width,
            c.y + f * height,
            c.z + v * width * 0.4,
          );
          const col = ((p.sx - g.originX) / g.cw) | 0;
          const row = ((p.sy - g.originY) / g.ch) | 0;

          const inner = f < 0.58 && Math.abs(v) < 0.5;
          g.plotZ(col, row, inner ? 20 : 18, (inner ? core : flame) * 8 + 7, p.z - 0.03);
        }
      }
    }
  }

  drawSmoke() {
    const g = this.grid;
    for (const s of this.smoke) {
      const p = this.project(s.x, s.y, s.z);
      const col = ((p.sx - g.originX) / g.cw) | 0;
      const row = ((p.sy - g.originY) / g.ch) | 0;
      const fade = 1 - s.life / s.max;
      if (fade <= 0.04) continue;
      const shade = Math.max(1, Math.round(fade * 5));
      g.plotZ(col, row, fade > 0.5 ? 2 : 0, this.cake.slots.smoke * 8 + shade, p.z);
    }
  }

  /** Blow every candle out and leave a little smoke behind. */
  blowCandles() {
    if (this.blown) return false;
    this.blown = true;
    this.blowAt = this.time;

    for (const c of this.candles) {
      for (let k = 0; k < 10; k++) {
        this.smoke.push({
          x: c.x + (this.rnd() - 0.5) * 0.018,
          y: c.y + 0.01 + this.rnd() * 0.02,
          z: c.z,
          vx: (this.rnd() - 0.5) * 0.035,
          vy: 0.055 + this.rnd() * 0.075,
          life: 0,
          max: 1.8 + this.rnd() * 1.4,
        });
      }
    }

    this.spawnConfetti();
    return true;
  }

  /** True once every flame is out. */
  get candlesOut() {
    return this.blown && this.candleLife.every((v) => v <= 0.02);
  }

  /** Returns the number of characters on screen this frame. */
  render() {
    const g = this.grid;
    g.beginFrame();
    this.drawTitle();
    this.drawStars();
    g.drawPoints(this.bouquet.cloud, this.flowers, this.cam);
    this.drawCake();
    this.drawFlames();
    this.drawSmoke();
    this.drawFalling();
    this.drawConfetti();
    const letters = g.rasterise();
    g.present();
    return letters;
  }
}

/**
 * cake.js — the birthday cake, built from the same point cloud as the flowers.
 *
 * The bouquet is a 3D scene seen from the front, so a cake drawn as a plain
 * rectangle would read as a wall. Instead every tier is a real elliptical
 * cylinder: a wall swept around an ellipse, capped by a filled disc.
 *
 * The whole cake is then rotated forward by TILT before it is placed, which
 * is what makes the top of the cake — and therefore the candles — visible.
 * The scene camera itself stays almost level, because tilting it would tilt
 * the flowers too.
 *
 *   local space   x → right, y → up, z → toward the viewer
 *   world space   after TILT about x, then translated to ANCHOR
 */

import { createCloud, KIND } from './cloud.js';
import { mulberry32 } from './rng.js';

const TAU = Math.PI * 2;
const TILT = 0.40;
const CT = Math.cos(TILT);
const ST = Math.sin(TILT);

/** Where the cake sits in the scene. Lower and much nearer than the bouquet. */
const ANCHOR = { x: 0, y: -1.52, z: -0.95 };

/** Cake dimensions, in world units. */
const BASE_Y = 0;
const T1 = { y: 0.02, h: 0.30, rx: 0.50, rz: 0.300 };
const T2 = { y: 0.32, h: 0.25, rx: 0.350, rz: 0.205 };
const TOP = T2.y + T2.h;

export function buildCake(base = 0) {
  const cloud = createCloud();
  const rnd = mulberry32(0x0ca4e);

  const colours = [];
  const slot = (hex) => {
    const i = colours.indexOf(hex);
    if (i >= 0) return i;
    colours.push(hex);
    return colours.length - 1;
  };

  const bodyCol = slot('#d99a55');
  const bodyDeep = slot('#a86f38');
  const frostCol = slot('#fff5e6');
  const frostDeep = slot('#efd9be');
  const plateCol = slot('#b9c6d6');
  const wickCol = slot('#4b3a2a');
  const flameCol = slot('#ff9d3c');
  const coreCol = slot('#fff3b0');
  const smokeCol = slot('#8d95a1');
  const candleCols = [slot('#f7a3c2'), slot('#ffe3a3'), slot('#a9d9f5')];
  const sprinkleCols = [slot('#f26d8d'), slot('#7fd18a'), slot('#f2c14a'), slot('#8ab6f2')];

  /* local → world: rotate forward, then translate */
  const toWorld = (x, y, z) => [
    ANCHOR.x + x,
    ANCHOR.y + y * CT - z * ST,
    ANCHOR.z + y * ST + z * CT,
  ];

  const put = (col, tone, x, y, z) => {
    const w = toWorld(x, y, z);
    // Glyph floor. The middle of the brightness ramp is punctuation
    // (`* / \ |`), so a large flat surface — a cylinder wall — turns into a
    // woven texture that no longer reads as a solid object. Pushing the cake
    // into the dense end of the ramp keeps the shading while making it look
    // like cake.
    const dense = 140 + tone * 0.45;
    cloud.add({
      closed: w, open: w, pivot: w,
      col: base + col,
      kind: KIND.FOLIAGE,
      tone: dense | 0,
      u: 1,
      fi: 0,
      jit: (rnd() * 255) | 0,
    });
  };

  /* ── one tier: elliptical wall + filled top ───────────────────────────── */

  function wall(cy, h, rx, rz, col, steps, rows) {
    for (let a = 0; a < steps; a++) {
      const ang = (a / steps) * TAU;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      // Back-face cull: the far half of the wall is hidden by the cake itself,
      // and drawing it would cover the top face we want to see.
      if (sa < -0.03) continue;
      const front = 0.5 - 0.5 * sa;           // smaller z is nearer the camera
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        const tone = 44 + 172 * Math.pow(front, 1.8) + 34 * v;
        put(col, tone | 0, ca * rx, cy + v * h, sa * rz);
      }
    }
  }

  function topDisc(cy, rx, rz, col, tone, n) {
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const u = i / n;
        const w = j / n;
        const d2 = u * u + w * w;
        if (d2 > 1) continue;
        put(col, (tone + 34 * (1 - d2)) | 0, u * rx, cy, w * rz);
      }
    }
  }

  /* ── frosting: a rim with scalloped drips ─────────────────────────────── */

  function frosting(cy, rx, rz, phase, steps) {
    // A continuous rim first…
    for (let a = 0; a < steps; a++) {
      const ang = (a / steps) * TAU;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const front = 0.5 - 0.5 * sa;
      put(frostCol, (232 + 22 * front) | 0, ca * (rx + 0.008), cy + 0.012, sa * (rz + 0.006));
      put(frostCol, (212 + 26 * front) | 0, ca * (rx + 0.008), cy + 0.004, sa * (rz + 0.006));
    }

    // …then a handful of separate drips hanging off it. Drawing a drip at
    // every step turned the whole wall into a wavy curtain, which is what
    // made the cake read as a striped box instead of a frosted tier.
    const drips = 11;
    for (let d = 0; d < drips; d++) {
      const ang = (d / drips) * TAU + phase * 0.6;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const front = 0.5 - 0.5 * sa;
      const len = 0.055 + 0.10 * (0.5 + 0.5 * Math.sin(ang * 3 + phase));
      for (let r = 0; r <= 9; r++) {
        const t = r / 9;
        put(frostCol, (222 + 26 * front - 74 * t) | 0,
          ca * (rx + 0.008), cy - t * len, sa * (rz + 0.006));
      }
    }
  }

  /* ── build ────────────────────────────────────────────────────────────── */

  // plate
  topDisc(BASE_Y, 0.62, 0.375, plateCol, 128, 30);
  for (let a = 0; a < 96; a++) {
    const ang = (a / 96) * TAU;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    put(plateCol, (150 + 70 * (0.5 - 0.5 * sa)) | 0, ca * 0.62, BASE_Y - 0.008, sa * 0.375);
  }

  // bottom tier
  wall(T1.y, T1.h, T1.rx, T1.rz, bodyCol, 168, 16);
  // a second, darker wall inset just behind the front face reads as shadow
  for (let a = 0; a < 70; a++) {
    const ang = (a / 70) * TAU;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    if (sa > 0.1) continue;                    // back only
    for (let r = 0; r <= 8; r++) {
      put(bodyDeep, 92, ca * (T1.rx + 0.004), T1.y + (r / 8) * T1.h, sa * (T1.rz + 0.003));
    }
  }
  frosting(T1.y + T1.h, T1.rx, T1.rz, 0.4, 168);

  // top tier
  wall(T2.y, T2.h, T2.rx, T2.rz, bodyCol, 132, 14);
  frosting(T2.y + T2.h, T2.rx, T2.rz, 1.9, 132);
  topDisc(TOP + 0.004, T2.rx, T2.rz, frostCol, 214, 24);

  // a pink band between the tiers
  for (let a = 0; a < 120; a++) {
    const ang = (a / 120) * TAU;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    put(frostDeep, (176 + 44 * (0.5 - 0.5 * sa)) | 0, ca * (T1.rx + 0.010), T1.y + T1.h - 0.045, sa * (T1.rz + 0.008));
    put(frostDeep, (150 + 40 * (0.5 - 0.5 * sa)) | 0, ca * (T1.rx + 0.010), T1.y + T1.h - 0.082, sa * (T1.rz + 0.008));
  }

  // sprinkles on the top tier
  for (let i = 0; i < 46; i++) {
    const a = rnd() * TAU;
    const rr = Math.sqrt(rnd()) * 0.86;
    const x = Math.cos(a) * rr * T2.rx;
    const z = Math.sin(a) * rr * T2.rz;
    put(sprinkleCols[(rnd() * sprinkleCols.length) | 0], 232, x, TOP + 0.006, z);
  }

  /* ── candles ──────────────────────────────────────────────────────────── */

  const candles = [];
  const N_CANDLES = 5;

  for (let i = 0; i < N_CANDLES; i++) {
    const x = (i - (N_CANDLES - 1) / 2) * 0.105;
    const z = Math.sin(i * 1.9) * 0.018;
    const h = 0.14 + (i % 2 ? 0.018 : -0.010);
    const col = candleCols[i % candleCols.length];

    // candle body: two columns of points, plus a stripe every few steps
    for (let r = 0; r <= 12; r++) {
      const v = r / 12;
      const y = TOP + 0.004 + v * h;
      const stripe = r % 4 === 0 ? 1 : 0;
      put(col, stripe ? 240 : 210, x - 0.014, y, z);
      put(col, stripe ? 226 : 200, x - 0.007, y, z);
      put(col, stripe ? 236 : 214, x, y, z);
      put(col, stripe ? 220 : 196, x + 0.007, y, z);
      put(col, stripe ? 232 : 190, x + 0.014, y, z);
    }
    // wick
    put(wickCol, 120, x, TOP + 0.004 + h, z);
    put(wickCol, 96, x, TOP + 0.016 + h, z);

    const w = toWorld(x, TOP + 0.020 + h, z);
    candles.push({ x: w[0], y: w[1], z: w[2] });
  }

  return {
    cloud,
    colours,
    candles,
    slots: { flame: base + flameCol, core: base + coreCol, smoke: base + smokeCol },
  };
}

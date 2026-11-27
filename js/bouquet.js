/**
 * bouquet.js — the composition.
 *
 * A bouquet is not a grid of flowers. It is 19 stems converging on one waist,
 * the heads fanned across a shallow dome so the middle ones sit in front. The
 * arrangement uses golden-angle phyllotaxis — the same spiral a sunflower uses
 * for its seeds — because that is the cheapest way to get even coverage with
 * no visible rows and no visible rings:
 *
 *     θᵢ = i · 137.5°        rᵢ = √(i / N)
 *
 * The square root is what makes the density uniform: area grows as r², so
 * radius must grow as √i for equal area per point.
 *
 * Everything here is built once. Growth, sway and opening are per-frame
 * scalars in scene.js — never a rebuild.
 */

import {
  createCloud, packCloud, addStem, addBlade, addDome, addRibbon, KIND, TAU,
} from './cloud.js';
import { buildLily, buildRose, makeFrame } from './flowers.js';
import { mulberry32 } from './rng.js';

const FLOWER_COUNT = 19;
const GOLDEN = Math.PI * (3 - Math.sqrt(5)); // 137.507…°, the golden angle

export function buildBouquet(mode, cfg) {
  const isRose = mode === 'rose';
  const rnd = mulberry32(isRose ? 0x5eed21 : 0x5eed11);

  const cloud = createCloud();
  const colours = [];
  const slot = (hex) => {
    const found = colours.indexOf(hex);
    if (found >= 0) return found;
    colours.push(hex);
    return colours.length - 1;
  };

  const pal = cfg[mode];
  const mix = pal.mix.map(slot);
  const stemCol = slot(pal.stem);
  const leafCol = slot(pal.leaf);
  const domeCol = slot(pal.dome || pal.foliage || pal.leaf);
  const ribbonCol = slot(pal.ribbon);
  const deepCol = slot(pal.mix[1] || pal.mix[0]);

  /* ── the 19 heads ─────────────────────────────────────────────────────── */

  const flowers = [];
  const RX = 1.06;
  const RY = 0.62;
  const DEPTH = 0.34;

  // Which colour each flower gets. Golden-angle neighbours are index
  // neighbours, so stepping through the palette in order guarantees that no
  // two flowers that actually touch share a colour.
  const bag = [];
  for (let i = 0; i < FLOWER_COUNT; i++) bag.push(mix[i % mix.length]);

  for (let i = 0; i < FLOWER_COUNT; i++) {
    const d = Math.sqrt(i / (FLOWER_COUNT - 1)); // 0 centre … 1 edge
    const a = i * GOLDEN;

    // Phyllotaxis gives an even disc; a bouquet is narrower at the waist, so
    // squeeze the x radius as the point moves below the middle.
    const sy = Math.sin(a) * d;
    const taper = 1 - 0.24 * Math.max(0, -sy);

    const x = Math.cos(a) * d * RX * taper;
    const y = sy * RY + 0.10;
    // Smaller z is nearer the camera, so the centre of the bouquet sits in
    // front of the rim — the heads bulge toward you, like a real bunch.
    const z = -DEPTH * (1 - d * d);

    // Every flower faces the camera, splayed outward. Without this the heads
    // sit as flat discs seen edge-on and the bouquet reads as a slab.
    const dirX = d === 0 ? 0 : Math.cos(a);
    const dirY = d === 0 ? 0 : Math.sin(a);
    const tiltZ = -dirX * 0.52;
    const tiltX = Math.PI / 2 - dirY * 0.52;

    const scale = (isRose ? 0.30 : 0.295) * (0.88 + 0.20 * (1 - d));

    const frame = makeFrame(x, y, z, tiltX, tiltZ, scale, rnd);
    frame.col = bag[i];
    frame.colDark = deepCol;

    if (isRose) buildRose(cloud, frame);
    else buildLily(cloud, frame);

    flowers.push({
      x, y, z, d,
      open: 0,
      scale: 0,
      // Stem timing, seconds. Centre flowers move first, the rim ripples after.
      t0: 0.45 + 0.34 * d,
      t1: 0.45 + 0.34 * d + 1.35,
      t2: 0, t3: 0, t4: 0, t5: 0,
    });
  }

  /* ── a static entry, so foliage/grass/ribbon share the petal code path ── */

  const STATIC = flowers.length;
  flowers.push({ static: true, x: 0, y: 0, z: 0, d: 0, open: 0, scale: 1 });

  /* ── stems, leaves ────────────────────────────────────────────────────── */

  const waist = [0, -1.04, -0.10];

  for (let i = 0; i < FLOWER_COUNT; i++) {
    const f = flowers[i];
    const base = [f.x, f.y - 0.16, f.z - 0.24];

    addStem(cloud, {
      from: waist,
      to: base,
      bend: f.x * 0.34,
      radius: 0.014,
      steps: 20,
      col: stemCol,
      fi: i,
      rnd,
    });

    // Leaves only on the outer ring, so nothing green threads through the
    // middle of the bouquet where the flowers should meet each other.
    if (f.d > 0.5) {
      for (let l = 0; l < 2; l++) {
        const ang = Math.atan2(f.y - 0.10, f.x)
          + (l === 0 ? -0.55 : 0.55)
          + (rnd() - 0.5) * 0.3;
        const dx = Math.cos(ang);
        const dy = Math.sin(ang) * 1.15;
        const norm = Math.hypot(dx, dy) || 1;

        addBlade(cloud, {
          base: [dx * 0.70, dy * 0.70 - 0.04, -0.10],
          dir: [(dx / norm) * 0.62, (dy / norm) * 0.62 + 0.58, 0.06],
          side: [-dy / norm, dx / norm, 0],
          length: 0.26 + rnd() * 0.14,
          width: 0.05 + rnd() * 0.02,
          curl: 0.5,
          along: 8,
          across: 3,
          col: leafCol,
          fi: i,
          tone: 132,
          u0: 0.55,
          rnd,
        });
      }
    }
  }

  /* ── foliage behind the heads ─────────────────────────────────────────── */

  addDome(cloud, {
    cx: 0, cy: -0.26, cz: -0.34,
    rx: isRose ? 0.78 : 0.72,
    ry: isRose ? 0.50 : 0.44,
    rz: 0.20,
    count: isRose ? 1200 : 260,
    col: domeCol,
    rnd,
  });

  /* ── base: grass for lilies, a wrapped handle for roses ───────────────── */

  if (isRose) {
    // Wrapped paper: diagonal bands narrowing to a point below the waist.
    for (let i = 0; i < 700; i++) {
      const t = rnd();
      const y = -1.05 - t * 0.34;
      const radius = 0.13 * (1 - t * 0.72);
      const a = rnd() * TAU;
      cloud.add({
        closed: [Math.cos(a) * radius, y, Math.sin(a) * radius * 0.55 + 0.10],
        open: [Math.cos(a) * radius, y, Math.sin(a) * radius * 0.55 + 0.10],
        col: ribbonCol,
        kind: KIND.RIBBON,
        fi: STATIC,
        tone: 150,
        u: 0.05 + 0.95 * t,
        jit: (rnd() * 255) | 0,
      });
    }
  } else {
    // Grass: tall blades rising from the base, denser in the middle.
    for (let i = 0; i < 30; i++) {
      const t = i / 29;
      const spread = (rnd() - 0.5) * 2;
      const x = spread * 0.58 * (1 - Math.abs(spread) * 0.35);
      const ang = (rnd() - 0.5) * 1.5;
      addBlade(cloud, {
        base: [x, -1.06, 0.12 + (rnd() - 0.5) * 0.10],
        dir: [Math.sin(ang) * 0.35, 1, Math.cos(ang) * 0.1],
        side: [Math.cos(ang), 0, Math.sin(ang) * 0.4],
        length: 0.42 + rnd() * 0.34 + (1 - Math.abs(spread)) * 0.14,
        width: 0.022 + rnd() * 0.012,
        curl: 0.45,
        along: 10,
        across: 3,
        col: slot(pal.grass),
        kind: KIND.GRASS,
        fi: STATIC,
        tone: 185,
        u0: 0.05 + 0.35 * t,
        rnd,
      });
    }
  }

  /* ── the ribbon at the waist ──────────────────────────────────────────── */

  addRibbon(cloud, {
    cx: 0, cy: -0.98, cz: 0.14,
    rx: 0.20, rz: 0.11, height: 0.10,
    count: isRose ? 220 : 260,
    col: ribbonCol,
    rnd,
  });

  // Two tails hanging off the knot.
  for (let i = 0; i < 90; i++) {
    const t = i / 89;
    const side = i % 2 === 0 ? -1 : 1;
    cloud.add({
      closed: [side * (0.16 + t * 0.10), -1.02 - t * 0.26, 0.15 + t * 0.03],
      open: [side * (0.16 + t * 0.10), -1.02 - t * 0.26, 0.15 + t * 0.03],
      col: ribbonCol,
      kind: KIND.RIBBON,
      fi: STATIC,
      tone: 160,
      u: 0.3 + 0.7 * t,
      jit: (rnd() * 255) | 0,
    });
  }

  return {
    cloud: packCloud(cloud),
    flowers,
    colours,
    mode,
    statics: STATIC,
  };
}

/**
 * cloud.js — the point cloud and the primitives that fill it.
 *
 * A bouquet is ~40,000 points. Each point carries two positions:
 *
 *   closed  (ox,oy,oz) — where it sits when the flower is still a bud
 *   open    (px,py,pz) — where it sits when the flower is fully open
 *
 * The renderer lerps between them with one scalar per flower, so "petals
 * unfurling" costs 3 multiplies per point instead of rebuilding geometry.
 * The two passes are generated with the same seed and the same loop order,
 * which guarantees point i of the bud is the same point as point i of the
 * bloom. That invariant is the whole trick.
 *
 * Positions are also stored relative to a pivot (the flower's base), so a bud
 * can grow from nothing to full size without a second geometry pass.
 *
 * World space: y up, +z toward the camera, roughly -1..1 in every axis.
 */

export const KIND = {
  PETAL: 0,
  STEM: 1,
  LEAF: 2,
  FOLIAGE: 3,
  GRASS: 4,
  RIBBON: 5,
};

const TAU = Math.PI * 2;

export function createCloud() {
  const cloud = {
    n: 0,
    ox: [], oy: [], oz: [],
    px: [], py: [], pz: [],
    ax: [], ay: [], az: [], // pivot-relative closed position
    bx: [], by: [], bz: [], // closed -> open delta
    fx: [], fy: [], fz: [], // pivot
    col: [], jit: [], kind: [], u: [], fi: [], tone: [],

    /**
     * Add one point.
     * @param {object} p
     * @param {number[]} p.closed  [x,y,z] when closed
     * @param {number[]} p.open    [x,y,z] when open
     * @param {number[]} p.pivot   [x,y,z] the point this scales around
     */
    add(p) {
      const i = cloud.n++;
      const c = p.closed;
      const o = p.open;
      const v = p.pivot || c;
      cloud.ox[i] = c[0]; cloud.oy[i] = c[1]; cloud.oz[i] = c[2];
      cloud.px[i] = o[0]; cloud.py[i] = o[1]; cloud.pz[i] = o[2];
      cloud.ax[i] = c[0] - v[0]; cloud.ay[i] = c[1] - v[1]; cloud.az[i] = c[2] - v[2];
      cloud.bx[i] = o[0] - c[0]; cloud.by[i] = o[1] - c[1]; cloud.bz[i] = o[2] - c[2];
      cloud.fx[i] = v[0]; cloud.fy[i] = v[1]; cloud.fz[i] = v[2];
      cloud.col[i] = p.col;
      cloud.jit[i] = p.jit ?? 0;
      cloud.kind[i] = p.kind ?? KIND.PETAL;
      cloud.u[i] = p.u ?? 1;
      cloud.fi[i] = p.fi ?? 0;
      cloud.tone[i] = p.tone ?? 150;
      return i;
    },
  };
  return cloud;
}

/**
 * Freeze the growable arrays into typed arrays. Called once after the bouquet
 * is built; everything downstream reads these and never allocates.
 */
export function packCloud(cloud) {
  const n = cloud.n;
  const f32 = (src) => Float32Array.from(src);
  return {
    n,
    ax: f32(cloud.ax), ay: f32(cloud.ay), az: f32(cloud.az),
    bx: f32(cloud.bx), by: f32(cloud.by), bz: f32(cloud.bz),
    fx: f32(cloud.fx), fy: f32(cloud.fy), fz: f32(cloud.fz),
    col: Uint8Array.from(cloud.col),
    jit: Uint8Array.from(cloud.jit),
    kind: Uint8Array.from(cloud.kind),
    u: f32(cloud.u),
    fi: Uint16Array.from(cloud.fi),
    tone: Uint8Array.from(cloud.tone),
  };
}

/* ────────────────────────────────────────────────────────────── primitives */

/** Cubic Bézier on three scalars. */
function cubic(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

/**
 * A stem: a tube of points from the waist to the flower base.
 *
 * The path is a quadratic Bézier whose control point sits above the waist and
 * offset sideways, which is what makes a bundle of stems splay outward instead
 * of rising as parallel rods.
 */
export function addStem(cloud, opts) {
  const { from, to, bend = 0, radius = 0.012, steps = 20, col, fi, tone = 150, rnd } = opts;
  const cx = from[0] + bend;
  const cy = from[1] + (to[1] - from[1]) * 0.55;
  const cz = from[2] + bend * 0.6;

  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const it = 1 - t;
    const x = it * it * from[0] + 2 * it * t * cx + t * t * to[0];
    const y = it * it * from[1] + 2 * it * t * cy + t * t * to[1];
    const z = it * it * from[2] + 2 * it * t * cz + t * t * to[2];

    // Two points either side of the path so the stem is a tube, not a thread.
    const spread = radius * (0.7 + 0.6 * rnd());
    const ang = rnd() * TAU;
    const dx = Math.cos(ang) * spread;
    const dz = Math.sin(ang) * spread;

    cloud.add({
      closed: [x + dx, y, z + dz],
      open: [x + dx, y, z + dz],
      col, fi, kind: KIND.STEM, u: t, tone,
      jit: (rnd() * 255) | 0,
    });
    cloud.add({
      closed: [x - dx, y, z - dz],
      open: [x - dx, y, z - dz],
      col, fi, kind: KIND.STEM, u: t, tone,
      jit: (rnd() * 255) | 0,
    });
  }
}

/**
 * A leaf or a blade of grass: a tapered ribbon that curves away from its stem.
 *
 * width(s) = sin(πs)^0.6 tapers to a point at both ends, which is what stops a
 * blade from looking like a rectangle.
 */
export function addBlade(cloud, opts) {
  const {
    base, dir, side, length, width, curl = 0.35,
    along = 9, across = 3, col, fi, kind = KIND.LEAF, u0 = 0, tone = 165, rnd,
  } = opts;

  for (let i = 0; i <= along; i++) {
    const s = i / along;
    const taper = Math.pow(Math.sin(Math.PI * s), 0.6);
    // The blade arcs: it rises along `dir` then falls away along `side`.
    const bend = curl * s * s;
    const px = base[0] + dir[0] * length * s + side[0] * length * bend;
    const py = base[1] + dir[1] * length * s + side[1] * length * bend;
    const pz = base[2] + dir[2] * length * s + side[2] * length * bend;

    for (let j = 0; j <= across; j++) {
      const w = (j / across) * 2 - 1;
      const off = w * width * taper;
      cloud.add({
        closed: [px + side[0] * off, py + side[1] * off, pz + side[2] * off],
        open: [px + side[0] * off, py + side[1] * off, pz + side[2] * off],
        col, fi, kind, u: u0 + (1 - u0) * s, tone,
        jit: (rnd() * 255) | 0,
      });
    }
  }
}

/**
 * A dome of foliage: the green mass that fills the gaps between flowers so the
 * bouquet never shows black through itself.
 *
 * Points are distributed on a squashed hemisphere using the cosine
 * distribution, which keeps the density even instead of clustering at the pole.
 */
export function addDome(cloud, opts) {
  const { cx = 0, cy = 0, cz = 0, rx, ry, rz, count, col, tone = 76, rnd } = opts;
  for (let i = 0; i < count; i++) {
    const phi = rnd() * TAU;
    const cosT = rnd() * 0.94 + 0.02; // 0.02..0.96, upper hemisphere
    const sinT = Math.sqrt(1 - cosT * cosT);
    const jitter = 0.94 + rnd() * 0.12;
    const x = cx + Math.cos(phi) * sinT * rx * jitter;
    const y = cy + cosT * ry * jitter;
    const z = cz + Math.sin(phi) * sinT * rz * jitter;
    cloud.add({
      closed: [x, y, z], open: [x, y, z], col, kind: KIND.FOLIAGE, tone,
      // Small u = bottom of the dome, so the foliage grows upward from the
      // waist instead of raining down from the top.
      u: 0.12 + 0.88 * cosT,
      jit: (rnd() * 255) | 0,
    });
  }
}

/** A ribbon band: a slightly tilted ring of points around the waist. */
export function addRibbon(cloud, opts) {
  const { cx, cy, cz, rx, rz, height, count, col, tone = 170, rnd } = opts;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rnd() * 0.02;
    const y = cy + (rnd() - 0.5) * height;
    const wobble = 1 + (rnd() - 0.5) * 0.1;
    const x = cx + Math.cos(a) * rx * wobble;
    const z = cz + Math.sin(a) * rz * wobble;
    cloud.add({
      closed: [x, y, z], open: [x, y, z], col, kind: KIND.RIBBON, tone,
      u: 0.1 + 0.9 * rnd(),
      jit: (rnd() * 255) | 0,
    });
  }
}

export { cubic, TAU };

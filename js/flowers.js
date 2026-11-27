/**
 * flowers.js — how a lily and a rose are shaped out of points.
 *
 * Both species share one surface: a petal is a ribbon parameterised by
 *
 *     u  ∈ [0,1]   along the petal, 0 at the base, 1 at the tip
 *     v  ∈ [-1,1]  across the petal, 0 at the midrib
 *
 * and swept by an arc whose angle grows from `tilt` (how far the petal has
 * already leaned out of the bud) to `tilt + curl` (how far the tip flops).
 *
 *     r(u) = length · sin(bend) · u      ← reach away from the axis
 *     h(u) = length · cos(bend) · u      ← height along the axis
 *     w(u) = width · sin(πu)^taper       ← half-width, tapering at both ends
 *
 * Because `bend` depends on u, the petal is a curve, not a plane. Because `w`
 * tapers, it is pointed at the tip and pinched at the base — which is exactly
 * the difference between a petal and a rectangle.
 *
 * The whole flower is generated twice: once with the bud parameters (small,
 * steep, wrapped) and once with the open parameters (full size, splayed).
 * Same petal table, same loop order ⇒ point i lines up with point i, so the
 * renderer can lerp. See cloud.js.
 */

import { KIND, TAU } from './cloud.js';

/**
 * One point on a petal, in the petal's own frame.
 * x = outward, y = up, z = across.
 */
function petalLocal(u, v, p) {
  const bend = p.tilt + p.curl * u * u;
  const sinB = Math.sin(bend);
  const cosB = Math.cos(bend);

  const reach = p.length * sinB * u;
  const height = p.length * cosB * u;
  const half = p.width * Math.pow(Math.sin(Math.PI * Math.min(u, 1)), p.taper);

  // Cupping: the edges of the petal lift (or drop) away from the midrib.
  // Negative cup curls them toward the flower's centre, which is what makes a
  // rose look wrapped instead of flat.
  const cup = p.cup * (1 - v * v) * u;

  return [
    reach + cosB * cup,
    height - sinB * cup,
    v * half,
  ];
}

/**
 * Build one flower into the cloud.
 *
 * `frame` describes where the flower sits and how it leans:
 *   { x, y, z, tiltX, tiltZ, scale, col, rnd }
 *
 * The lean is baked in at build time rather than applied per frame — a flower
 * never changes its angle, so there is no reason to pay for it 30 times a
 * second.
 */
export function buildLily(cloud, frame) {
  const { rnd, col } = frame;
  const azBase = rnd() * TAU;

  // Six petals in two whorls of three, the second whorl offset by 60°.
  const petals = [];
  for (let w = 0; w < 2; w++) {
    for (let k = 0; k < 3; k++) {
      petals.push({
        az: azBase + w * (Math.PI / 3) + k * (TAU / 3),
        len: 0.82 + rnd() * 0.22,
        wid: 0.29 + rnd() * 0.06,
        curl: 0.34 + rnd() * 0.20,
      });
    }
  }

  const US = 32; // samples along the petal
  const VS = 17; // samples across it

  const CLOSED = { tilt: 0.07, curl: 0.55, cup: 0.55, taper: 0.62 };
  const OPEN = { tilt: 1.20, cup: 1.10, taper: 0.52 };

  for (let p = 0; p < petals.length; p++) {
    const petal = petals[p];
    const cosA = Math.cos(petal.az);
    const sinA = Math.sin(petal.az);

    for (let iu = 0; iu <= US; iu++) {
      const u = iu / US;
      for (let iv = 0; iv <= VS; iv++) {
        const v = (iv / VS) * 2 - 1;

        const c = petalLocal(u, v, {
          ...CLOSED, length: petal.len * 0.42, width: petal.wid * 0.82,
        });
        const o = petalLocal(u, v, {
          ...OPEN, length: petal.len, width: petal.wid,
          curl: petal.curl,
        });

        put(cloud, frame, c, o, cosA, sinA, col, u, v);
      }
    }
  }

  // Stamens: six filaments arcing out of the centre, each with an anther.
  for (let s = 0; s < 6; s++) {
    const az = azBase + (s / 6) * TAU + 0.3;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const lift = 0.10 + rnd() * 0.07;
    for (let i = 0; i <= 11; i++) {
      const t = i / 11;
      const r = 0.05 + 0.13 * t;
      const y = lift * (1 - 0.35 * t * t);
      const c = [r, y, 0];
      const o = [r, y, 0];
      const jitter = (rnd() - 0.5) * 0.006;
      put(cloud, frame, c, o, cosA, sinA, col, t, null, jitter);
    }
  }

  // Pistil: a central column rising from the flower's heart, so each lily
  // has a readable centre instead of blending into its neighbours.
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const y = 0.04 + t * 0.42;
    const c = [0, y * 0.35, 0];
    const o = [0, y, 0];
    put(cloud, frame, c, o, 1, 0, col, t, null);
  }
}

export function buildRose(cloud, frame) {
  const { rnd, col, colDark } = frame;
  const azBase = rnd() * TAU;

  // Five rings, each rotated half a petal against the one below so they
  // interlock instead of stacking like coins.
  const RINGS = [4, 5, 6, 7, 8];
  const petals = [];
  for (let ring = 0; ring < RINGS.length; ring++) {
    const count = RINGS[ring];
    const offset = azBase + (ring % 2) * (Math.PI / count);
    for (let k = 0; k < count; k++) {
      petals.push({
        ring,
        az: offset + (k / count) * TAU,
        len: 0.44 * (1 - ring * 0.105) * (0.94 + rnd() * 0.12),
        wid: 0.26 * (1 - ring * 0.085) * (0.94 + rnd() * 0.12),
        curl: 0.34 - ring * 0.045,
        baseR: 0.082 * ring,
      });
    }
  }

  const US = 19;
  const VS = 14;

  for (let p = 0; p < petals.length; p++) {
    const petal = petals[p];
    const cosA = Math.cos(petal.az);
    const sinA = Math.sin(petal.az);

    // Outer rings lie flatter; inner rings stand up and wrap the centre.
    const openTilt = 1.34 - petal.ring * 0.17;
    const closedTilt = 0.10 + petal.ring * 0.02;

    // Outer petals are darker, which is what gives a rose its depth.
    const shade = petal.ring >= 3 ? colDark : col;

    for (let iu = 0; iu <= US; iu++) {
      const u = iu / US;
      for (let iv = 0; iv <= VS; iv++) {
        const v = (iv / VS) * 2 - 1;

        const c = petalLocal(u, v, {
          length: petal.len * 0.55,
          width: petal.wid * 0.9,
          tilt: closedTilt,
          curl: 0.5,
          cup: 0.5,
          taper: 0.45,
        });
        const o = petalLocal(u, v, {
          length: petal.len,
          width: petal.wid,
          tilt: openTilt,
          curl: petal.curl,
          cup: -0.28,
          taper: 0.36,
        });

        // Push the ring outward from the centre before rotating.
        c[0] += petal.baseR * 0.35;
        o[0] += petal.baseR;

        put(cloud, frame, c, o, cosA, sinA, shade, u, v);
      }
    }
  }

  // A dark knot in the middle so the innermost ring does not look hollow.
  for (let i = 0; i < 40; i++) {
    const a = rnd() * TAU;
    const r = rnd() * 0.055;
    const pt = [r * Math.cos(a), 0.10 + rnd() * 0.06, r * Math.sin(a)];
    cloud.add({
      closed: transform(frame, pt), open: transform(frame, pt),
      pivot: [frame.x, frame.y, frame.z],
      col: colDark, kind: KIND.PETAL, jit: (rnd() * 255) | 0, tone: 54,
    });
  }
}

/* ────────────────────────────────────────────────────────────── transforms */

/**
 * Azimuth-rotate a petal-local point, apply the flower's lean, and add the
 * origin. Both the closed and the open position go through the same transform,
 * which is why the flower does not skew as it opens.
 *
 * `tone` is how much light this point catches, 0..255. It is what draws the
 * petal: bright at the tip, dim at the base, a touch brighter along the
 * midrib — so each petal gets a readable gradient even though the colour
 * never changes.
 */
function put(cloud, frame, c, o, cosA, sinA, col, u, v, jitter = 0) {
  const cc = transform(frame, c, cosA, sinA, jitter);
  const oo = transform(frame, o, cosA, sinA, jitter);

  // Petals are mostly flat in colour, but glyph density carries the shape:
  // brighter along the midrib/tip, darker at the rim so each petal reads.
  let tone = 0.22 + 0.60 * u;
  if (v !== null) {
    const av = Math.abs(v);
    tone += 0.18 * (1 - v * v);
    if (av > 0.80) tone -= (av - 0.80) * 1.8;
  }
  if (tone < 0) tone = 0;
  else if (tone > 1) tone = 1;

  // The throat of a flower is darker than its tips. Baking that in at build
  // time costs nothing at runtime and gives every head a visual anchor, so
  // nineteen flowers stop reading as one continuous mass.
  const dark = frame.colDark !== undefined;
  const throat = dark && u < 0.30;
  // The outer edge of the petal takes the dark material too, so two petals
  // that touch are separated by a line of deep colour instead of merging.
  const rim = dark && v !== null && Math.abs(v) > 0.86;

  cloud.add({
    closed: cc,
    open: oo,
    pivot: [frame.x, frame.y, frame.z],
    col: throat || rim ? frame.colDark : col,
    kind: KIND.PETAL,
    jit: (frame.rnd() * 255) | 0,
    tone: (tone * 255) | 0,
  });
}

function transform(frame, pt, cosA = 1, sinA = 0, jitter = 0) {
  // 1. spin the petal to its azimuth
  const rx = pt[0] * cosA - pt[2] * sinA;
  const rz = pt[0] * sinA + pt[2] * cosA;
  const ry = pt[1];

  // 2. lean the whole flower
  const { cosTz, sinTz, cosTx, sinTx, scale } = frame;
  const x1 = rx * cosTz - ry * sinTz;
  const y1 = rx * sinTz + ry * cosTz;

  const y2 = y1 * cosTx - rz * sinTx;
  const z2 = y1 * sinTx + rz * cosTx;

  return [
    frame.x + x1 * scale + jitter,
    frame.y + y2 * scale,
    frame.z + z2 * scale + jitter,
  ];
}

/** Precompute the trig a flower frame needs. */
export function makeFrame(x, y, z, tiltX, tiltZ, scale, rnd) {
  return {
    x, y, z, scale, rnd,
    cosTx: Math.cos(tiltX), sinTx: Math.sin(tiltX),
    cosTz: Math.cos(tiltZ), sinTz: Math.sin(tiltZ),
  };
}

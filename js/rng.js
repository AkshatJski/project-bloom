/**
 * rng.js — deterministic randomness.
 *
 * Every flower, star and petal is placed by a seeded generator. That matters
 * for two reasons:
 *
 *   1. The bouquet looks identical on every visit. A garden that reshuffles
 *      itself each reload feels like a demo, not a gift.
 *   2. The "closed bud" pass and the "fully open" pass must produce the exact
 *      same number of points in the same order, so the renderer can lerp
 *      between them index-by-index. Same seed ⇒ same layout ⇒ safe to lerp.
 *
 * mulberry32 is a 32-bit PRNG: one multiply, a couple of xors, no state
 * bigger than a word. It is not cryptographic and does not need to be.
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turn any string into a 32-bit seed (FNV-1a). */
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A cheap per-index pseudo-random in [0,1). Used for glyph jitter. */
export function noise(i) {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

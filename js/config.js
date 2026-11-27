/**
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║  config.js — the only file you need to edit.                          ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 *
 * Everything personal lives here. The rest of the project is the renderer.
 *
 * A rule worth keeping: a placeholder is honest, an invented fact is not.
 * If you do not have something true to put in a field, leave it empty — the
 * page degrades gracefully and simply says less.
 */

export const CONFIG = {
  /* ──────────────────────────────────────────────────────── who it is for */

  /** Her name. It appears under the bouquet and in the big lettering. */
  name: 'Himadri',

  /** The big words drawn in characters *behind* the bouquet. */
  titleTop: 'HAPPY BIRTHDAY',

  /** Screen-reader heading and the browser tab title. */
  headline: 'happy birthday, Himadri',

  /** The dedication under the bouquet. */
  dedication: 'FOR YOU',

  /** The button that blows the candles out. */
  wishLabel: 'blow the candles  ·  make a wish',

  /**
   * The note revealed after the candles go out.
   * Leave `paragraphs` empty and the card never appears.
   */
  note: {
    from: '',
    paragraphs: [
      'PLACEHOLDER — the note goes here.',
    ],
  },

  /** The little handle in the corner, like a signature. Set '' to hide it. */
  handle: '@bloom',

  /* ────────────────────────────────────────────────────────────── the look */

  /** Which bouquet loads first: 'lily' or 'rose'. */
  mode: 'lily',

  /** How long the bloom takes, in seconds. The videos are ~7.5s. */
  bloomSeconds: 7.4,

  /** Start with the code panel open? */
  codeOpen: false,

  /**
   * Colours, as plain hex. Each entry is one "material"; the renderer turns
   * every material into 8 depth-shaded steps automatically.
   *
   * `mix` is the list a single flower picks from at random, so a bouquet of
   * 19 is not all one colour.
   */
  lily: {
    mix: ['#d8283c', '#efe2c0', '#d9c243', '#b02a86', '#cf6a22', '#efe2c0', '#d8283c', '#8e4fa8'],
    stamen: '#e8c14a',
    stem: '#3f9a4c',
    leaf: '#2f7d3a',
    grass: '#46b054',
    dome: '#1b4426',
    ribbon: '#c8c352',
  },

  rose: {
    mix: ['#c01830', '#8c1024', '#e23a52', '#a81530', '#f0738a'],
    stamen: '#f2c14a',
    stem: '#2f7d3a',
    leaf: '#276b32',
    foliage: '#1f5c2a',
    dome: '#16301c',
    ribbon: '#b9b23e',
  },

  /* ──────────────────────────────────────────────────────────── performance */

  grid: {
    /**
     * How many character cells to aim for. Higher = finer ASCII, more work.
     * 22000 is comfortable on a laptop; the renderer scales this down on
     * small screens and drops it further if the frame rate sags.
     */
    cells: 30000,
    /** Never render the glyph buffer larger than this many device pixels. */
    maxPixels: 4.4e6,
  },

  /** Ambient life. Set to 0 to remove a layer entirely. */
  stars: 130,
  sparkles: 7,
  fallingPetals: 26,

  /* ────────────────────────────────────────────────────────────── the words */

  /** Shown in the code panel header. Purely cosmetic. */
  filename: 'bouquet.js',
};

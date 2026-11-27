/**
 * ascii.js — the glyph rasteriser. This is the whole trick.
 *
 * The naive way to draw 20,000 characters is 20,000 `fillText` calls, which
 * costs more than a whole frame's budget. The naive way to fix that is to
 * batch runs of same-coloured characters — but depth shading makes almost
 * every neighbouring cell a slightly different colour, so the runs are two
 * characters long and it saves nothing.
 *
 * So we do not use the text API at all at render time.
 *
 *   Build time  →  render each glyph once into a tiny offscreen canvas, read
 *                  back its alpha, and store the ink pixels as buffer offsets.
 *   Frame time  →  write those pixels straight into one ImageData buffer and
 *                  hand the buffer to the canvas in a single putImageData.
 *
 * Because every character owns a disjoint rectangle of the buffer, there is
 * no blending to do: the ink pixel is simply written. That is one store per
 * pixel instead of a full composite, and it is why this holds 30 fps.
 *
 * Depth is resolved with a z-buffer of the same size as the character grid:
 * one float per cell, smallest depth wins, so the front of the bouquet
 * occludes the back with no sorting at all.
 */

/** Brightness ramp. Low ink → high ink. The mix of punctuation, letters and
 *  digits is what gives the texture its "someone typed this" feel. */
export const RAMP = [
  '.', ',', ':', ';', '-', '=', '+', '*', '/', '\\', '|',
  'o', 'x', 'X', '0', 'O', '#', '%', '&', '@', '8',
];

const SHADES = 8;
const FOV = 3.0;
const DIST = 3.0;

function parseHex(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export class GlyphGrid {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.cells = opts.cells ?? 22000;
    this.maxPixels = opts.maxPixels ?? 4.4e6;
    this.font = opts.font || 'ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, monospace';

    this.palette = [];
    this.stars = [];

    this.cols = 0;
    this.rows = 0;
    this.cw = 0;
    this.ch = 0;
    this.cwDev = 0;
    this.chDev = 0;
    this.W = 0;
    this.H = 0;
    this.dpr = 1;

    this.resize();
  }

  /* ─────────────────────────────────────────────────────────── geometry */

  resize() {
    const cssW = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const cssH = Math.max(1, this.canvas.clientHeight || window.innerHeight);

    // Cap the device resolution: the buffer is filled from scratch every
    // frame, so its size is a direct tax on the frame budget.
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    dpr = Math.min(dpr, Math.sqrt(this.maxPixels / (cssW * cssH)));
    dpr = Math.max(0.75, dpr);

    const W = Math.round(cssW * dpr);
    const H = Math.round(cssH * dpr);

    // cw/ch ≈ 0.69 keeps monospace cells from looking tall and gappy while
    // still letting the glyphs breathe.
    const ch = Math.sqrt((W * H) / (0.69 * this.cells));
    const cw = ch * 0.69;

    const cwDev = Math.max(3, Math.round(cw));
    const chDev = Math.max(4, Math.round(ch));
    const cols = Math.max(8, Math.floor(W / cwDev));
    const rows = Math.max(8, Math.floor(H / chDev));

    this.dpr = dpr;
    this.W = W;
    this.H = H;
    this.cwDev = cwDev;
    this.chDev = chDev;
    this.cols = cols;
    this.rows = rows;
    this.cw = cwDev / dpr;
    this.ch = chDev / dpr;

    // Centre the grid so glyph cells line up with whole pixels.
    this.originX = Math.floor((W - cols * cwDev) / 2);
    this.originY = Math.floor((H - rows * chDev) / 2);

    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    this.buf = new Uint8ClampedArray(W * H * 4);
    this.image = new ImageData(this.buf, W, H);

    this.zbuf = new Float32Array(cols * rows);
    this.cellGlyph = new Uint8Array(cols * rows);
    this.cellCol = new Uint16Array(cols * rows);

    this.atlas = this._buildAtlas();
  }

  /**
   * Render every glyph once and remember where its ink lands.
   *
   * `off` holds the byte offset of each ink pixel relative to the cell's top
   * left corner *in the full-size buffer*, so the frame loop only has to add
   * one base offset.
   */
  _buildAtlas() {
    const { cwDev, chDev, W, font } = this;
    const c = document.createElement('canvas');
    c.width = cwDev;
    c.height = chDev;
    const g = c.getContext('2d', { willReadFrequently: true });

    // Size the font so one character's advance is exactly one cell wide.
    g.font = `100px ${font}`;
    const perPx = g.measureText('M').width / 100 || 0.6;
    let size = cwDev / perPx;
    size = Math.min(size, chDev * 1.34);
    size = Math.max(3, size);

    const atlas = [];
    for (const glyph of RAMP) {
      g.clearRect(0, 0, cwDev, chDev);
      g.font = `${size}px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(glyph, cwDev / 2, chDev / 2 + chDev * 0.04);

      const data = g.getImageData(0, 0, cwDev, chDev).data;
      const off = [];
      const alpha = [];
      for (let y = 0; y < chDev; y++) {
        for (let x = 0; x < cwDev; x++) {
          const a = data[(y * cwDev + x) * 4 + 3];
          if (a > 40) {
            off.push((y * W + x) * 4);
            alpha.push(a);
          }
        }
      }
      atlas.push({ off: Int32Array.from(off), alpha: Uint8Array.from(alpha) });
    }
    return atlas;
  }

  /**
   * Turn a list of hex colours into a palette of 8 depth steps each, so a
   * point only has to carry one small integer: material × 8 + shade.
   */
  setPalette(colours) {
    this.palette = [];
    for (const hex of colours) {
      const [r, g, b] = parseHex(hex);
      for (let s = 0; s < SHADES; s++) {
        // 0.36 → 1.0. The floor matters: too low and every flower turns muddy
        // at the back of the bouquet instead of merely dim.
        const k = 0.36 + Math.pow(s / (SHADES - 1), 0.8) * 0.64;
        this.palette.push([(r * k) | 0, (g * k) | 0, (b * k) | 0]);
      }
    }
  }

  /* ──────────────────────────────────────────────────────────── drawing */

  beginFrame() {
    this.zbuf.fill(1e9);
    this.cellGlyph.fill(0);
  }

  /** Plot one character directly, bypassing depth. Used for the starfield. */
  plot(col, row, glyphIdx, paletteIdx) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
    const i = row * this.cols + col;
    this.cellGlyph[i] = glyphIdx + 1;
    this.cellCol[i] = paletteIdx;
  }

  /** Plot one character only if it is in front of whatever is already there. */
  plotZ(col, row, glyphIdx, paletteIdx, z) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
    const i = row * this.cols + col;
    if (z >= this.zbuf[i]) return;
    this.zbuf[i] = z;
    this.cellGlyph[i] = glyphIdx + 1;
    this.cellCol[i] = paletteIdx;
  }

  /**
   * Project the point cloud and resolve it into character cells.
   *
   * Per point: two rotations, one perspective divide, one z-test. The flower
   * interpolation is two multiplies because the closed and open positions
   * were pre-split into pivot-relative deltas at build time.
   */
  drawPoints(cloud, flowers, cam) {
    const {
      n, ax, ay, az, bx, by, bz, fx, fy, fz,
      col, jit, kind, u, fi, tone,
    } = cloud;

    const { cols, rows, cw, ch, originX, originY, zbuf, cellGlyph, cellCol } = this;
    const { ppu, cx, cy, yaw, pitch } = cam;

    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const cpit = Math.cos(pitch), spit = Math.sin(pitch);
    const invCw = 1 / cw;
    const invCh = 1 / ch;
    const rampMax = RAMP.length - 1;

    for (let i = 0; i < n; i++) {
      const k = kind[i];
      const f = flowers[fi[i]];

      let x, y, z;

      if (k === 0) {
        // Petal: interpolate bud → bloom, then grow about the flower's base.
        const sc = f.scale;
        if (sc < 0.002) continue;
        const op = f.open;
        x = fx[i] + (ax[i] + bx[i] * op) * sc;
        y = fy[i] + (ay[i] + by[i] * op) * sc;
        z = fz[i] + (az[i] + bz[i] * op) * sc;
      } else {
        // Everything else just appears: reveal it as growth passes its
        // position along the stem, blade or dome.
        const prog = k === 3 ? f.fol : k === 4 ? f.grass : k === 5 ? f.ribbon : f.stem;
        if (u[i] > prog) continue;
        x = fx[i];
        y = fy[i];
        z = fz[i];
      }

      // yaw
      const X = x * cyaw + z * syaw;
      const Z0 = -x * syaw + z * cyaw;
      // pitch
      const Y = y * cpit - Z0 * spit;
      const Z = y * spit + Z0 * cpit;

      const persp = FOV / (DIST + Z);
      const sx = cx + X * persp * ppu;
      const sy = cy - Y * persp * ppu;

      const cc = ((sx - originX) * invCw) | 0;
      const rr = ((sy - originY) * invCh) | 0;
      if (cc < 0 || cc >= cols || rr < 0 || rr >= rows) continue;

      const ci = rr * cols + cc;
      if (Z >= zbuf[ci]) continue;
      zbuf[ci] = Z;

      // Two different questions, two different answers:
      //   `shade`  how bright the colour is  → depth only, so a flower is one
      //            flat colour instead of a gradient.
      //   `lum`    how dense the character is → depth × surface tone, so the
      //            petals still have texture.
      // `Z` grows away from the camera (the projection divides by 3 + Z), so
      // smaller is nearer and therefore brighter. Clamped because the cake
      // sits well in front of the flowers and would otherwise overshoot.
      let depth = 0.52 - Z * 0.50;
      if (depth < 0.06) depth = 0.06;
      else if (depth > 1) depth = 1;

      let lum = (0.14 + 0.88 * (tone[i] / 255)) * (0.42 + 0.80 * depth);
      lum += (jit[i] / 255 - 0.5) * 0.10;
      if (lum < 0) lum = 0;
      else if (lum > 1) lum = 1;

      let gi = (lum * rampMax + 0.5) | 0;
      if (gi > rampMax) gi = rampMax;

      let shade = (0.8 + 6.4 * depth + 0.5) | 0;
      if (shade > SHADES - 1) shade = SHADES - 1;
      else if (shade < 0) shade = 0;

      cellGlyph[ci] = gi + 1;
      cellCol[ci] = col[i] * SHADES + shade;
    }
  }

  /**
   * Turn the character grid into pixels.
   * Returns the number of characters drawn, which is what the HUD reports.
   */
  rasterise() {
    const {
      cols, rows, cwDev, chDev, W, buf,
      cellGlyph, cellCol, atlas, palette, originX, originY,
    } = this;

    buf.fill(0);
    let letters = 0;

    for (let row = 0; row < rows; row++) {
      const rowBase = originY + row * chDev;
      for (let c = 0; c < cols; c++) {
        const idx = row * cols + c;
        const g = cellGlyph[idx];
        if (g === 0) continue;
        letters++;

        const glyph = atlas[g - 1];
        const off = glyph.off;
        const al = glyph.alpha;
        const len = off.length;
        if (len === 0) continue;

        const pc = palette[cellCol[idx]] || palette[0];
        const r = pc[0], gr = pc[1], b = pc[2];
        const base = (rowBase * W + originX + c * cwDev) * 4;

        for (let k = 0; k < len; k++) {
          const p = base + off[k];
          const a = al[k];
          buf[p] = (r * a) >> 8;
          buf[p + 1] = (gr * a) >> 8;
          buf[p + 2] = (b * a) >> 8;
          buf[p + 3] = 255;
        }
      }
    }

    return letters;
  }

  present() {
    this.ctx.putImageData(this.image, 0, 0);
  }

  /** Render the grid as plain text — used by "save as text". */
  toText() {
    const lines = [];
    for (let row = 0; row < this.rows; row++) {
      let line = '';
      for (let c = 0; c < this.cols; c++) {
        const g = this.cellGlyph[row * this.cols + c];
        line += g === 0 ? ' ' : RAMP[g - 1];
      }
      lines.push(line.replace(/\s+$/, ''));
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n');
  }
}

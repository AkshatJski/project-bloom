/**
 * title.js — the words behind the flowers.
 *
 * The big lettering is not HTML. It is a stencil: the text is drawn once into
 * a canvas exactly the size of the character grid, the alpha channel is read
 * back, and every lit pixel becomes one character cell. The renderer then
 * plots those cells *before* the bouquet, so the flowers grow over the words
 * and the letters read as something standing behind them.
 *
 * Doing it this way means the text is made of the same glyphs as the flowers,
 * it obeys the same grid, and it never needs a font file.
 */

const FONT = '"Arial Black", "Segoe UI", system-ui, sans-serif';

/**
 * @param {object} o
 * @param {number} o.cols   grid columns
 * @param {number} o.rows   grid rows
 * @param {Array<{text:string,size:number,center:number}>} o.lines
 *        size/center are fractions of the grid height.
 * @returns {Int32Array} cell indices (row * cols + col) that are inside a glyph
 */
export function buildTitleMask({ cols, rows, lines }) {
  if (cols < 8 || rows < 8) return new Int32Array(0);

  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, cols, rows);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  for (const line of lines) {
    const text = line.text;
    const maxW = cols * (line.maxWidth ?? 0.94);
    let size = Math.max(7, Math.round(line.size * rows));

    // Shrink until the line fits, so a long name never runs off the grid.
    let advances = [];
    let total = 0;
    for (let pass = 0; pass < 6; pass++) {
      g.font = `900 ${size}px ${FONT}`;
      advances = [];
      total = 0;
      for (const ch of text) {
        const a = g.measureText(ch).width + size * 0.055;
        advances.push(a);
        total += a;
      }
      if (total <= maxW) break;
      size = Math.max(7, Math.floor(size * (maxW / total)));
    }
    if (total > maxW) continue;

    g.font = `900 ${size}px ${FONT}`;
    let x = cols / 2 - total / 2;
    const y = line.center * rows;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const adv = advances[i];
      if (ch !== ' ') g.fillText(ch, x + adv / 2, y);
      x += adv;
    }
  }

  const data = g.getImageData(0, 0, cols, rows).data;
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const base = y * cols;
    for (let x = 0; x < cols; x++) {
      if (data[(base + x) * 4 + 3] > 112) cells.push(base + x);
    }
  }
  return Int32Array.from(cells);
}

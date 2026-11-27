/**
 * panel.js — the drawer at the bottom that shows the code that drew the
 * bouquet.
 *
 * The code is not a screenshot and not a hardcoded string: it is fetched from
 * `js/ascii.js` at runtime and sliced out by brace-matching, so the panel can
 * never drift out of sync with the renderer it is describing. If someone
 * edits the projection loop, the panel shows the new version on the next
 * reload.
 *
 * Syntax highlighting is a single regex alternation, applied one line at a
 * time. That is enough for a 90-line excerpt and costs about a millisecond.
 */

const KEYWORDS =
  'const|let|var|function|return|if|else|for|while|of|in|new|class|export|import|from|this|continue|break|typeof|void';

const TOKENS = new RegExp(
  [
    '\\/\\/[^\\n]*',                                  // line comment
    '\\/\\*[\\s\\S]*?\\*\\/',                          // block comment
    "'(?:\\\\.|[^'\\\\])*'",                           // single-quoted string
    '"(?:\\\\.|[^"\\\\])*"',                           // double-quoted string
    '`(?:\\\\.|[^`\\\\])*`',                           // template literal
    `\\b(?:${KEYWORDS})\\b`,                           // keyword
    '\\b\\d+(?:\\.\\d+)?\\b',                          // number
    '[A-Za-z_$][\\w$]*(?=\\s*\\()',                    // call site
  ].join('|'),
  'g',
);

const COMMENT_RE = /^(\/\/|\/\*)/;
const STRING_RE = /^['"`]/;
const NUMBER_RE = /^\d/;
const KEYWORD_RE = new RegExp(`^(?:${KEYWORDS})$`);

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
}

function highlight(line) {
  let out = '';
  let last = 0;
  let match;

  TOKENS.lastIndex = 0;
  while ((match = TOKENS.exec(line)) !== null) {
    out += escapeHtml(line.slice(last, match.index));
    const tok = match[0];
    let cls = 'tok-fn';
    if (COMMENT_RE.test(tok)) cls = 'tok-com';
    else if (STRING_RE.test(tok)) cls = 'tok-str';
    else if (NUMBER_RE.test(tok)) cls = 'tok-num';
    else if (KEYWORD_RE.test(tok)) cls = 'tok-key';
    out += `<span class="${cls}">${escapeHtml(tok)}</span>`;
    last = match.index + tok.length;
  }
  out += escapeHtml(line.slice(last));
  return out;
}

/**
 * Pull a function out of a source file by name, using brace depth.
 * Returns { firstLine, lines } where firstLine is 1-based.
 */
function extractFunction(source, signature) {
  const lines = source.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;

  let depth = 0;
  let opened = false;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; opened = true; }
      else if (ch === '}') depth--;
    }
    if (opened && depth === 0) {
      return { firstLine: start + 1, lines: lines.slice(start, i + 1) };
    }
  }
  return null;
}

export class CodePanel {
  constructor({ panel, body, fileLabel, fpsLabel, source, signature }) {
    this.panel = panel;
    this.body = body;
    this.fileLabel = fileLabel;
    this.fpsLabel = fpsLabel;
    this.source = source;
    this.signature = signature;
    this.open = false;
    this.loaded = false;
  }

  async load() {
    if (this.loaded) return;
    this.loaded = true;

    let text = '';
    try {
      const res = await fetch(this.source, { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      text = await res.text();
    } catch {
      this.body.innerHTML =
        '<div class="row"><span class="c tok-com">// could not load the source — serve the folder over http:// and reload</span></div>';
      return;
    }

    const found = extractFunction(text, this.signature);
    if (!found) {
      this.body.textContent = text.slice(0, 4000);
      return;
    }

    const html = found.lines
      .map((line, i) => {
        const n = found.firstLine + i;
        return `<div class="row"><span class="n">${n}</span><span class="c">${highlight(line) || ' '}</span></div>`;
      })
      .join('');

    this.body.innerHTML = html;
    this.fileLabel.textContent = this.source;
  }

  setFps(fps) {
    this.fpsLabel.textContent = fps > 0 ? String(Math.round(fps)) : '—';
  }

  toggle(force) {
    this.open = force === undefined ? !this.open : force;
    this.panel.classList.toggle('is-open', this.open);
    this.panel.setAttribute('aria-hidden', this.open ? 'false' : 'true');
    if (this.open) this.load();
    return this.open;
  }
}

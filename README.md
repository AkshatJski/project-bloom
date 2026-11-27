# Project Bloom

A single-page, zero-dependency ASCII-art bouquet for the browser — lilies, roses, a slow bloom, and a code panel that shows the renderer drawing itself.

## Run it

Any static server works (ES modules need `http://`, not `file://`):

```bash
npm run start
# or
python -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/`.

## Personalize

Edit **`js/config.js`** — it is the only file you need to touch. Every personal field is a clearly marked placeholder; leave `name` empty to keep the page as “FOR YOU”.

## Controls

- **mode** — switch between lilies and roses
- **save as text** — downloads the current ASCII frame as `bouquet.txt`
- **replay** — restart the bloom
- **`</>`** — toggle the source-code panel
- Keyboard (when a control is not focused): `Space` replay, `M` mode, `C` code panel

## Project shape

- `index.html` — markup and element IDs
- `css/ascii.css` — layout, typography, panel, motion/reduced-motion
- `js/config.js` — personal content and tunables
- `js/rng.js` — seeded PRNG for deterministic geometry
- `js/cloud.js` — point cloud, packed typed arrays, stem/leaf/dome/ribbon primitives
- `js/flowers.js` — parametric lily/rose petal geometry (closed + open positions)
- `js/bouquet.js` — phyllotaxis composition, stems/leaves/ribbon
- `js/ascii.js` — glyph atlas, z-buffer, projection, rasterisation, `putImageData`
- `js/scene.js` — bloom timeline, camera sway, stars/sparkles/falling petals
- `js/panel.js` — fetches and syntax-highlights the renderer source
- `js/main.js` — boot, rAF loop, HUD, controls, resize/visibility/reduced-motion

## Notes

- Vanilla HTML/CSS/ES6 modules, Canvas 2D, no build step, no runtime dependencies.
- Respects `prefers-reduced-motion` (static full bloom, no sway/petals).
- `reference/` is gitignored (local reference videos only).

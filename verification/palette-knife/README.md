# Palette knife verification — 9 December 2026

The previous knife was the Fluid Paint bristle preset. The registered knife now
uses `media/knife.js`: a rigid contact face, finite per-stroke paint lanes,
paint pickup, pressure-controlled scraping, side ridges and a lift-off bead.

## Evidence

- `before/knife.png`: original renderer, five standard strokes, captured before editing.
- `after.png`, `comparison.png`: new renderer, same test definitions and default size/colour.
- `scrape.png`, `pickup.png`: isolated scrape and colour carry checks.
- `checks.json`: 19 renderer and integration checks, all passed.
- `ui-checks.json`: five standard strokes run through the actual app, plus controls and layout.
- `interaction-checks.json`: direct mouse and emulated touch each drew a 480-pixel path,
  changed 20,359 pixels, and recorded a receipt. Oil and Acrylic still start their
  existing engine with the same four controls.
- `desktop.png`, `mobile.png`: rendered application at desktop and 390-pixel mobile widths.

Measured in the verification fixture: rotating the blade reduced the mark width
from 42 to 8 pixels. Full-pressure scraping left 1% of the original interior paint
height. Total paint-volume discrepancy was below 1e-6 relative; dense and sparse
pointer events produced matching fields. These are software checks, not empirical
claims about real paint. Actual stylus feel has not been tested on a physical tablet.

Run from the project root:

```sh
node tools/test_knife.mjs
node tools/test_knife_interaction.mjs
```

These use the existing headless Chrome harness and local HTTP server. They write
only the files in this verification directory; they do not rerun historical studies.
Old calibrations use a different browser-storage key and remain untouched.

Historical knife stroke recordings now render through the new model in the UI.
For the old renderer, import `legacyKnife` from `media/oil.js`.

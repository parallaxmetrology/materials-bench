# Materials bench: lab notes

The working record of the bench, in the order the work was done (dates are when each part was built or measured). The front page is [README.md](README.md); the explainer is [about.html](about.html).

Eleven drawing and painting media behind one stroke format. Each medium takes the same stroke and returns a receipt of what it did with it. Built 2026-11-26 from the open sources behind JasBlack/code-painter (whose own code is "All rights reserved" and is not used here).

On a phone or tablet (2026-11-26):

- Below 1,480 px wide the page is one column: the media as a scrolling row of chips, the sheet, then the panels.
- The sheet is shown scaled to the screen width but stays 960 × 640 underneath, so strokes, receipts and results are the same on every screen. Touches and pen strokes are mapped back to sheet pixels.
- Watercolour re-zooms its own canvas to the scale.
- Checked at 375, 768 and 1,200 px: nothing runs past the screen's edge on any tab, and drawing lands at the right sheet pixels.
- Drawing with a finger uses speed for pressure; a stylus uses its own pressure.

Run: `python3 tools/serve.py` from the repository's root, then open http://localhost:7861. That server turns caching off; a plain `http.server` lets the browser keep stale modules after edits. Desktop Chrome, Edge or Safari; the wet media need WebGL 2 and float textures.

## The media

| Medium | Engine | Source and licence | What this bench adds |
|---|---|---|---|
| Watercolour | Watercolor Playground's engine, bundled unchanged | msurguy/watercolor-playground, MIT (its fluid solver: PavelDoGreat/WebGL-Fluid-Simulation, MIT) | driven by script; pressure, size and colour from the stroke; a "has it dried" test |
| Watercolour, pinned edges | a copy of that engine, changed here | as above, MIT | a pinned wet front, puddle mixing, 32-bit pigment and water, each switchable (off = upstream); see "Pinned edges", "Exact pigment" and "Water" |
| Ink wash | inkwash's engine, sliced unchanged out of its page | johnowhitaker/inkwash, MIT | wrapped in a factory; coloured ink; a coarse wetness read-back for "has it dried" |
| Ink wash, exact | a copy of that engine, built from it by script | as above, MIT | 32-bit ink and water storage and an aspect-correct pen speed, each switchable (off = upstream); calibrated at the hands' stroke speed; a *stroke size is* switch (radius, as upstream, by default); see "Ink wash: exact" and "Dark ink" |
| Oil | Fluid Paint's simulator and brush, files unchanged | dli/paint, MIT | pressure (lowers the brush); a hex colour found in its RYB cube |
| Acrylic | Fluid Paint, set matte and stiffer | dli/paint, MIT | settings only |
| Palette knife | Fluid Paint, a broad dense loaded brush | dli/paint, MIT | settings only; still reads as a brush, not a blade |
| Brush line | written here | the dab model of libmypaint (ISC) and p5.brush (MIT); no code taken | bristle hairs that touch at different pressures, wobble and run dry; wet pickup; three mixers, one of them measured tubes |
| Pencil, charcoal, pastel, pastel (stick) | written here | the grain-gate idea of p5.brush and PigmentLab (both MIT); no code taken | procedural papers (fine, laid, honeycomb, bristol, canvas); material fills the tooth in layers; broken edges |
| Ballpoint | written here | the behaviour described in Ploma (no licence, so no code taken) | uneven ball flow, skipping at a light touch, gobs, bronzing where dye piles up |
| Relief | written here | idea from Vooolume (commercial product; idea only) | height map swept as a tube, lit as clay, ceramic, foam, gold, bronze or chrome |

Pigment mixing is a layer, not a medium. The brush line can mix three ways (`bench/mixing.js`):

- **light**: a screen's sRGB blend.
- **spectral**: spectral.js (rvanwijnen, MIT). Kubelka–Munk on a reflectance curve estimated from any sRGB colour.
- **measured**: the 16 measured tubes (Revigo spectra CC0, through Alice's claude-paint, MIT; the JS port and data are copied from `paint-mixing-measured/`). In this mode the sheet stores pigment amounts, not colours, and shows them as a Kubelka–Munk film over white.

The Mixing tab shows five colour pairs under all three.

## Stroke, receipt, replay

A stroke is `{ points: [{x, y, p, t}], color, size }`. Coordinates are document pixels (960 × 640, y down), `p` is pressure from 0 to 1, and `t` is milliseconds from the stroke's start. Every medium implements `begin / move / end / settle / snapshot / clear / destroy` (see `bench/core.js`).

A receipt (`receipt()` in `bench/core.js`) compares the sheet before and after:

- **asked**: points, length, duration, mean pressure, colours, size and footprint. The footprint is the path widened to 2 × size.
- **did**: pixels changed (ΔE ≥ 2), coverage (share of the footprint marked), spill (share of the change outside it), mean ΔE and ΔL, the mean laid colour, and a bounding box.
- **settle**: how long the medium took to come to rest. Wet media still wet after a set time are dried (the engine's own fix), and the receipt says so.

Strokes save as JSON, and any JSON of strokes replays into any medium (bench: *save strokes*, *replay strokes*). That is the way in for marks learned from images or masters: produce the point lists, then replay them through whichever medium.

## Learned marks (from the Hands library)

The *Learned marks* panel lets a hand from the Hands library draw a picture into the open medium. (`../hands` below is the Hands project, a sibling folder where this bench was built; it is not part of this repository. Its engine, hands and pictures are copied into `learned/`.)

**How it runs.** The bench keeps a copy of the Hands engine, the 24 hand files and the 23 studio pictures in `learned/`. `sh tools/sync_hands.sh` refreshes that copy, and `../hands` itself is never changed. A worker (`bench/learned-worker.mjs`) runs the hand exactly as Hand Studio's worker does, with invention off. Each stroke it lays (mark id, darkness, points, pressure) goes through `toBench()` in `bench/learned.js` and is played into the medium as it arrives.

**What carries over from each learned mark:**

- its path, fitted to the sheet;
- its pressure, scaled by how dark the hand meant the stroke and shaped by the mark's taper;
- its width (a pencil hairline stays fine, a wash stays broad);
- its hatch lines, offset by the mark's spacing, with ragged ends;
- its dots, one short stroke per dot.

The ink model does not carry over: the medium supplies the paper, the tooth and the wet behaviour. Ink is the hand's own colour (from its Hands medium) or the colour picker.

**The receipt** includes a `learned` block: the hand and its fingerprint, the picture, restraint, pressure and width factors, strokes from the hand and strokes laid, and a per-mark table (mark name, the sheet it was learned from, the place on that sheet, strokes laid with it). *Save strokes* keeps each stroke with its source (hand, mark, place), so the same strokes can be replayed through another medium.

**Checked 2026-11-26** (CPU media; each run 1,500 to 2,500 strokes, each under a minute):

- **Ingres through pencil** (pressure × 1.5): his 1822 self-portrait, with pure contours and modelled head. 11 of his 21 marks used.
- **Kollwitz through charcoal:** her 1934 self-portrait; all 23 marks used. The laid paper still adds horizontal ticks.
- **Hokusai through brush line:** *Lady Holding a Cat*, in swelling dark brush contours; 19 of his 21 marks used.
- **Van Gogh through ballpoint:** *Fountain in the Garden*, with his dash rhythms in iron-gall brown; 26 of his 28 marks used.

**Not yet checked:** the wet media (watercolour, ink wash, oil). They play in real time and need the page on screen; with the pane hidden, a run stalls (it does not fail).

**Fixed while doing this:**

- The spectral mixer's cache key let different colour pairs collide. Before the fix, brush-line spectral mixes, including the Mixing tab's spectral strips, could show a colour from another pair.
- The cache also drifted hue (5-bit rounding re-applied on every dab).
- Brush line stored colour in 8 bits, so faint dabs never added up.
- A fine pencil point now reaches into the tooth, so hairlines stay lines.

### Colour (step 1 of three)

The hand still sees only value. Colour comes from the picture, in two places (`bench/colour.js`):

- **Per stroke.** *colour: the picture's colour* takes each stroke's colour from what the picture holds under it. The hand put the stroke there to darken, so the colour is the mean of the darkest 40% of samples along the path. *the picture, 8 colours* snaps that to an 8-colour palette of the picture (k-means in CIELAB). With brush line's measured mixer, each colour becomes the nearest measured tube.
- **A lay-in first.** *lay in colour first* is a pass of broad strokes of local colour before the hand draws. The picture is blurred and read cell by cell; each cell gets a broad stroke along the local structure, lightest first. Cells as light as the picture's own paper or highlights are left bare. Wet media are dried before the hand starts, and the hand computes its strokes meanwhile.

Choosing a colour painting (the *Colour paintings* group, copied from the Two Drawings and Relief samples by `tools/sync_hands.sh`) sets both on.

The watercolour brush defaults to *auto*: rigger, detail, round or mop by the stroke's width. Each stroke is also capped at its own width. Before this, every learned stroke went through the broad round and fine marks became soft worms.

**Checked 2026-11-26:**

- **Degas (charcoal hand) through soft pastel, on his *Woman with a Towel*:** reads in colour (warm hair and flesh, yellow ground, blue-grey shadows); lay-in 653 strokes, hand 2,106, all 17 marks used.
- **Hokusai through watercolour, on Cézanne's still life (cell 26):** reads as a watercolour still life (apples in fine coloured rings, white cloth left as paper, dark primroses, blue-grey wall); colours more muted than Cézanne's.
- **Van Gogh through oil, on Gauguin's *Vision after the Sermon*:** the lay-in holds (red field, white bonnets, dark figures). His pen strokes, though, go on as fat dark brush strokes that bury the figures: Fluid Paint's smallest brush is wider than a pen line, and colour from the darker part of each stroke turns brown. An operating window: a pen hand is not a painting hand.

Next (not built): a colour hand (the engine measuring error in colour, each stroke choosing a palette colour), then hands taught through the bench media from painting corpora.

**Fixed:** the hand's per-stroke `dark` is darken-or-lift (a yes or no), not an amount. Reading it as an amount had cut every learned stroke's pressure to about 43%, which is why earlier runs needed pressure × 1.5 to 1.8. Pressure × 1 is now the hand's own pressure.

### The colour hand (step 3)

*colour: the colour hand chooses* runs the hand as a colour hand (`bench/colour-hand.mjs`, a subclass of the copied engine's Drawing; `../hands` is not touched). It is the default for the colour paintings.

**What the colour hand does:**

- **Sees the picture as it is.** It uses CIELAB: lightness as the engine's value (white paper at the engine's paper value), plus red–green and yellow–blue over 100. The engine's own value keying is not used, because inks have to land on real colours. The engine's `look` still supplies the structure: edge directions, coherence and scale.
- **Measures what is wrong in colour.** The error is the engine's own (edges against the picture's edges, block masses against its masses), summed over the three channels. The colour channels are weighted by *colour weight*.
- **Gives every stroke an ink.** The ink is the colour from the picture's palette (*colour hand palette*, k-means, default 12) nearest what the place under the stroke's seed should be. On watercolour and ink wash it may only choose inks darker than what is already there.
- **Lays opaquely.** Each covered pixel moves toward the ink by the stroke's coverage, in all three channels. That suits pastel and oil; for glazes it is a simplification.
- **Keeps the rest of the engine.** Its marks, how they are traced, how hard it presses, restraint, going back in, and the detail passes are all unchanged. A stroke stops where its ink no longer helps, in colour.

Each stroke reaches the bench carrying its ink. The colour hand also returns its own picture of what it laid (`bench.preview`). The receipt's `medium_vs_hand` gives how far the medium landed from that picture: mean ΔE, mean ΔL (positive means lighter than meant) and mean change in chroma (negative means duller than meant).

**Checked 2026-11-26 (the hand's own likeness is 1 minus the error left over the error at the start):**

| Hand → medium, picture | hand likeness | medium vs hand | reads as |
|---|---|---|---|
| Degas → soft pastel, *Woman with a Towel* | 0.903 (stopped by itself at 1,534 strokes; 10 of 17 marks) | ΔE 14.0, ΔL −9.5, chroma +4.2 | a Degas pastel: ochre wall, warm back and hair, blue-white towel |
| Hokusai → watercolour, Cézanne's still life | 0.897 (1,021 strokes; 17 of 21 marks) | ΔE 23.3, ΔL +21.2, chroma −5.1 | a pale watercolour; the hand meant saturated apples and dark leaves, and the medium laid them far lighter |
| Van Gogh → oil, Gauguin's *Vision after the Sermon* | 0.644 (1,500 strokes; 13 of 28 marks; 39% left bare) | not measured (run before the comparison was added) | red field, tree trunk and the dark figures hold, but the oil brush fattens his pen. The colour hand's own picture is a clear reed-pen colour drawing (checked headless), so the loss is in the medium. |

Headless check of the colour hand alone (Node, the hand's own picture): Hokusai on Cézanne 0.896 in 26 s; Degas on the towel 0.905 in 23 s; Van Gogh on Gauguin 0.637 in 8 s.

**What this leaves:**

- **Each medium's transfer is now measurable** against what the hand meant. The watercolour is about 21 L* too light, which is a calibration target: pigment load, or a feedback from the medium's result into the hand's canvas.
- **Fluid Paint cannot lay a pen-width line,** so pen hands will always fatten in oil.
- **Next:** hands taught through the bench media from painting corpora.

### Closing the watercolour gap: calibration, glazes, and the hand seeing the sheet

Three changes, each measured on Hokusai's colour hand drawing Cézanne's still life in watercolour.

**1. Calibration (`bench/calibrate.js`; *calibrate this medium* in the panel; kept per medium in this browser).**

- **How it works.** It lays three rows of swatches (8 test inks):
  - the inks as asked;
  - the inks corrected by how far one layer goes (`fL` in lightness, `fC` in chroma);
  - the inks corrected again, plus the residual of the nearest test inks (mostly hue drift), as a check.
- **Setting variants.** A medium can offer setting variants. For watercolour that is more pigment and less water, because no colour correction can make a medium lay more than it can. The variant with the smallest final error is kept, and its settings are used whenever the calibration is (*correct inks: by this medium's calibration*).
- **Watercolour results:**
  - as shipped (pigment 0.5, water 0.6), one layer lays about 18% of the way to its ink: ΔE 51.9 as is, 43.9 corrected;
  - pigment 1 and water 0.4: ΔE 7.2 corrected;
  - **pigment 1 and water 0.25 (kept):** ΔE 19.9 as is, 6.9 corrected. Blues, greens, browns and pinks land within about 1.5 to 3.5; saturated reds and yellows stay near 15 (out of range), and black near 9.

**2. Glazes.** On transparent media the colour hand now lays strokes as glazes (each layer filters the light), so it sees layers darken. Its palette gains tints. Calibration alone had overshot: single-layer correction plus many overlapping strokes made the sheet 15 L* too dark.

**3. The hand sees the sheet (*the hand sees the sheet: every 100 strokes*).**

- The worker pauses every N strokes. The bench lays everything sent, lets a wet medium settle briefly, and sends the real sheet back at the hand's size.
- The hand replaces its own picture with that sheet (`setSheet`) and draws on from what is really there: more where the medium fell short, nothing more where it overshot.
- The receipt records `saw_the_sheet`, and also `sheet_vs_picture`: the finished sheet against the picture itself.

**Measured against Cézanne's painting itself** (mean ΔE over the fitted area; lower is better):

| watercolour run | ΔE to the painting | ΔL |
|---|---|---|
| step 1: picture colour and lay-in | 28.9 | +24.6 |
| colour hand, no correction | 33.9 | +30.2 |
| + calibration | 22.0 | −15.3 |
| + glazing hand | 22.9 | −16.6 |
| **+ the hand sees the sheet (7 times; stopped by itself at 785 strokes)** | **18.7** | **−5.6** |
| (the glazing hand alone, its own picture: a perfect medium) | 16.7 | +0.2 |

With the loop on, the medium lands within ΔE 3.0 of what the hand meant (down from 22.8). That figure is partly circular, since the hand's picture is now the sheet; the painting comparison above is the independent check.

### Calibrating every colour medium, and what actually helps

**Calibration table.** *Calibrate every colour medium* (on the *Same strokes, every medium* tab) runs the calibration on each colour medium and shows a table: setting kept, how far one layer goes, ΔE as is and corrected, and the swatch sheet.

**Changes made along the way:**

- **Inks lighter than the paper** (pastel's toned sheet) are now measured too; the share is taken on either side of the paper.
- **Line media** (ink wash's pen, ballpoint, brush line's hairs) are read at the core of their marks, the 15% of pixels that changed most. A patch average there measures how close the lines are, which is the hand's business, not the ink's.
- **A correction is kept only if it beats laying the inks as they are.**
- **Ink wash** strength now follows the ink's colour (absorbance against near-black); before, every colour was scaled to full strength, so a pale ink laid as dark as black. It also gained an *ink strength* setting for calibration to try.

**Results (8 test inks, mean ΔE to the wanted ink):**

| medium | setting kept | one layer goes (L, chroma) | ΔE as is | ΔE corrected |
|---|---|---|---|---|
| oil | pigment 1, RGB colour model | 102%, 93% | 2.7 | 0.5 |
| acrylic | pigment 1, RGB colour model | 101%, 84% | 5.7 | 1.0 |
| relief | as set | 116%, 86% | 7.6 | 1.3 |
| palette knife | as set | 104%, 90% | 4.9 | 1.7 |
| soft pastel | softness 0.85 | 75%, 75% | 12.7 | 2.3 |
| watercolour | pigment 1, water 0.25 | 66%, 69% | 19.9 | 6.9 |
| brush line | load 1 | 85%, 98% (core) | 11.4 | 7.2 |
| ballpoint | flow 1 | 57%, 64% (core) | 27.4 | 10.8 |
| ink wash | ink strength 3.5 | 54%, 55% (core) | 27.5 | 15.9 |

*Watercolour and ink wash in this table were calibrated on a 120 Hz screen, before the wet media were stepped at a fixed rate. Recalibrated at 60 steps a second: watercolour ΔE 1.2 corrected (one layer goes 87%), ink wash 4.3. See* Measuring the wet media *below.*

**What helps a drawing, measured end to end** (colour hand; finished sheet against the painting, mean ΔE, scored offline the same way for every run):

| run | plain | colour corrected | settings + feedback | settings + correction + feedback |
|---|---|---|---|---|
| watercolour, Hokusai on Cézanne | 33.9 | 22.0 | **16.0** | 18.7 |
| pastel, Degas on *Woman with a Towel* | 9.4 (feedback only: 9.0) | 15.6 | **8.2** | 13.8 |
| oil, Van Gogh on Gauguin | 21.7 (step 1: 19.0) | not run | **19.7** | not run |

**Readings:**

- **The calibrated settings and the hand seeing the sheet help everywhere they were tried.** That is now the default (*correct inks: calibrated settings only*; *the hand sees the sheet: every 100 strokes*).
- **The colour correction hurts drawings, although it helps single swatches.** One swatch is one pass, but the hand lays many overlapping strokes. On an opaque medium they converge on the ink anyway; on a glaze they pile up. Either way a corrected (stronger) ink overshoots: pastel came out 10.7 L* too dark. It stays available as *calibrated settings and colours*.
- **Oil was already accurate per stroke.** Its remaining error is spatial: the brush is wider than a pen line, and the bonnets are left as bare canvas, brighter than Gauguin's cream (ΔL +9.9).
- **The watercolour with settings and feedback (16.0) slightly beat the colour hand's own ideal picture (16.7).** The hand answered the real paint as it went.

### A first pastel hand: Degas, taught in colour (2026-11-26)

**Corpus.** 20 Degas pastels, c. 1866 to 1905, public domain or CC0 at source, attributed to Edgar Degas without qualification:

- 12 from the Art Institute of Chicago, 5 from the Met, 3 from Cleveland;
- dancers, bathers, *Harlequin*, jockeys, a beach, the Lepic and Dietz-Monnin portraits.

How it was built and chosen:

- Candidates come from `tools/pastel_candidates.py` (metadata only; 36 found; written to `corpus/candidates-degas.json`).
- Left out: pastel over monotype or etching (part of the image is printed), distemper on canvas, and charcoal drawings with only touches of pastel.
- *Woman with a Towel* is held out for testing.
- The images were fetched with `../hands/tools/build_corpus.py` into `corpus/degas-pastel/` (17 MB; `spec.json` and `manifest.json` there). The book was made with `../hands/tools/build_book.py` into `books/degas-pastel/` (date order, kept in colour). `../hands` itself is not changed.

**Teaching (`tools/teach_hand.mjs`).** Same teaching as the Hands' `make_hand.mjs`: the hand reads the sheets in order and keeps a mark only when a place demands one it lacks (price 0.06, restraint 0.5, the engine's `degas` medium for proposals). The difference is the objective:

- **taught in colour** (`hands-taught/degas-pastel-colour.hand.json`): the colour hand's objective, so the error is summed over lightness and colour, with each sheet's own 12-colour palette. 17 marks, 15 learned. Against the value-taught hand it kept more soft side strokes (soft, soft narrow, long soft wide) and a contour restated twice, and no hairlines (the value-taught hand kept three hairline marks). Both kept a contour restated three times and thin edge lines. About 30 s a sheet.
- **taught in value** (`hands-taught/degas-pastel-value.hand.json`): the Hands engine as it is, on the same 20 sheets, as the control. 16 marks, 14 learned.

Taught hands are listed first in the bench's hand menu, marked "taught here".

**Tested on two held-out pictures** (*Woman with a Towel*, pastel; *Dancers, Pink and Green*, oil); mean ΔE to the picture:

| hand | its own colour picture: towel | dancers | through the bench pastel (settings + feedback): towel | dancers |
|---|---|---|---|---|
| Degas, charcoal (Hands library) | 9.5 | 12.7 | **8.0** | **8.4** |
| pastel corpus, taught in value | 9.4 | 12.9 | 8.2 | 9.1 |
| pastel corpus, taught in colour | **8.5** | **11.1** | 8.5 | 9.0 |

**Reading:**

- **Taught in colour, the hand is better on its own,** by 1 to 1.5 ΔE on both held-out pictures. Taught in value on the same sheets, it gains nothing over the charcoal hand.
- **Through the bench pastel, the gain disappears.** All three hands land within about 0.7 of each other, and the charcoal hand is slightly ahead. By eye the difference is character, not accuracy: the colour-taught hand's sheet is softer and more blended, the charcoal hand's crisper and more hatched.
- **The likely reason:** the marks were chosen against the Hands engine's own stamp, not the bench pastel that lays them, and the feedback loop corrects whatever the medium does. A hand taught *through* the bench medium (its trial strokes laid and judged in the bench pastel) is the step that could carry the gain into the medium. Not built.
- **Single runs.** Repeating the charcoal hand on the towel gave the same 8.0, so the medium runs repeat closely, but the differences are small.

### Teaching through the medium (2026-11-26)

`tools/teach_hand.mjs ... medium` teaches the colour hand through the bench's soft pastel (`bench/medium-hand.mjs`, `MediumDrawing`). The bench pastel runs headless in Node (a stand-in for the page) at the sheet's size, with its calibrated softness.

- **Drawn in the pastel.** The hand draws each teaching sheet there: every kept stroke is laid in the pastel, and the hand looks at the real pastel sheet at the start (the toned paper) and every 100 strokes after.
- **Marks judged in the pastel.** When the hand studies a place, each vocabulary's trial strokes (its own marks, and with the proposed mark) are laid in the pastel. What they answer is measured on the pastel sheet: colour error against the sheet, over the place plus a 24 px margin, so spill counts. Then the pastel is put back. A mark is kept only if, in the pastel, it answers better than the hand's own marks by more than the hand's price (scaled into the engine's units by the place's error in each).
- **The hand's own model** still proposes marks, places and traces strokes, and chooses inks.

**Result.** `hands-taught/degas-pastel-medium.hand.json`: 14 marks (12 learned, nearly all on the first three sheets), 20 to 78 trials a sheet judged in the pastel, 25 to 45 s a sheet. It ran to the 7,000-stroke cap on every sheet: the real pastel sheet never matches closely enough for the hand to stop.

**Four Degas hands, two held-out pictures, through the bench pastel (calibrated settings, sheet feedback every 100 strokes, 2,000 strokes).** Three bearings: colour error, structural similarity of lightness at 2 px (above the paper tooth), and the stroke-direction distribution of the structure tensor (orientation-histogram distance, lower is closer).

| hand | ΔE towel | ΔE dancers | SSIM towel | SSIM dancers | orientation towel | orientation dancers |
|---|---|---|---|---|---|---|
| Degas, charcoal (library) | **8.0** | **8.4** | **0.817** | **0.751** | 0.025 | 0.024 |
| pastel, taught in value | 8.2 | 9.1 | 0.809 | 0.731 | 0.019 | **0.017** |
| pastel, taught in colour | 8.5 | 9.0 | 0.801 | 0.746 | 0.025 | 0.018 |
| pastel, taught through the pastel | 8.4 | 8.9 | 0.809 | 0.731 | **0.017** | 0.019 |

On its own (its internal picture), the hand taught through the pastel scores worst: ΔE 9.9 and 13.2, against 8.5 and 11.1 for the colour-taught hand. That is consistent with its marks being chosen for what the pastel does with them, not for the hand's own model.

**Reading:**

- **Hand differences are small.** Through the bench pastel with sheet feedback, the four hands land within about 0.7 ΔE and 0.02 SSIM of each other. No hand leads on all three bearings.
- **The medium and the feedback decide the measured result.** At this scale, what a hand learned changes the character of the sheet (crisper and hatched against softer and blended), and none of these three bearings separates character.
- **Telling the hands apart needs a bearing on character:** the sheet's mark statistics against the teaching corpus's own sheets ("does this look like Degas's pastel marks"), not against the target picture.

### Character: are the marks Degas's? (`tools/character.py`)

Colour error and structure compare a sheet with the picture it was drawn from, so they measure fidelity. `tools/character.py` compares the *marks* with the marks on the teaching corpus's own sheets, using statistics that do not depend on what is drawn. Every image is read at 600 px on its long side, in CIELAB.

**Descriptors:**

- mark width: the share of lightness detail at 1, 2, 4 and 8 px;
- how line-like the texture is: structure-tensor coherence, median and 90th percentile;
- hatching: how parallel neighbouring marks run within 12 px;
- edge sharpness: kurtosis of gradient magnitude;
- broken colour: chroma detail below 3 px, against below 12 px;
- value range in use.

**Distance** is the mean absolute z-score against the spread across the corpus's sheets.

**Check on known images** (distance from the Degas pastel corpus):

- the corpus sheets, each against the others: median 0.76, max 1.95;
- held-out Degas works: *Dancers, Pink and Green* 0.61, *Woman with a Towel* 1.27;
- other painters: Vermeer 1.04, Gauguin 1.97, Cézanne 1.98.

Five images: a bearing, not a calibration.

**Each hand's own picture (no medium, the colour hand's render, 2,000 strokes):**

| hand | towel | dancers |
|---|---|---|
| Degas, charcoal (library) | 1.18 | 1.36 |
| Degas pastel, taught in value | 1.21 | **1.33** |
| Degas pastel, taught in colour | **1.17** | 1.45 |
| Degas pastel, taught through the pastel | 1.27 | 1.43 |
| Ingres, graphite | 1.77 | 1.74 |
| Hokusai, brush | 2.30 | 1.70 |
| Van Gogh, reed pen | 2.24 | 2.40 |

**Through the bench pastel (calibrated settings, sheet feedback; towel):**

- Degas hands 1.94 to 2.34: charcoal 2.02, value 2.27, colour **1.94**, through the pastel 2.34;
- Hokusai 5.51.
- On the dancers, the Degas hands score 4.61 to 5.47 (charcoal 4.61, closest). Van Gogh's run through the pastel stalled while the pane was hidden and was stopped, so it is not scored.

**Reading:**

- **The measure separates hands.** Every Degas hand is closer to Degas's pastel marks than Ingres, Hokusai or Van Gogh, by 0.25 to 1.1 on its own picture, and Hokusai stays far off through the pastel.
- **The four Degas hands carry the same character,** within about 0.1 of each other on their own pictures. The charcoal-taught hand is as close to Degas's *pastel* marks as the hands taught on the pastels: the marks a Degas sheet demands are much the same in charcoal and in pastel, at this measure.
- **The bench pastel moves every sheet away from Degas.** Its marks are far less line-like than his (coherence 5 to 17 standard deviations low) and full of fine grain (the honeycomb paper). That is now the largest character gap in the chain, larger than any difference between Degas hands. It is a property of the medium, and points at the medium (less grain, more line-like strokes) as the next thing to work on, not the hand.

### Improving the pastel: a stick (2026-11-26)

**New medium: *Soft pastel (stick)*** (`pastelstick` in `media/dry.js`), next to the round-dab *Soft pastel*, which is unchanged for comparison. New settings:

- **tip length:** the footprint is longer along the stroke than across it;
- **paper:** a new *toned wove* sheet, the same toned ground as the honeycomb paper with an even fine tooth;
- **streaks:** the stick's texture dragged along the stroke;
- **paper tooth:** how far the grain gates the deposit.

**Harness: `tools/medium_trial.mjs`.** A hand draws a picture through a CPU medium headless, as the bench does: the colour hand, sheet feedback every 100 strokes, no invention. It works at the scale the bench page draws at (the picture fitted to 960 × 640 at 0.94) and saves the sheet.

- At the bench's scale it reproduces the bench: ΔE 8.1 against 8.0, character 1.96 against 2.02. At the hand's own scale it does not (1.13), because the character measure is sensitive to grain size relative to the picture.
- It repeats exactly with a fixed seed. A small difference in the first sheet the hand sees changes its whole stroke sequence, though, and that alone moved character by up to 0.3. So each setting was run with three seeds (11, 23, 37).

**Sweep** (Degas's charcoal hand, mean of three seeds; character distance from the Degas pastel corpus, then ΔE to the picture):

| setting | towel character | towel ΔE | dancers character | dancers ΔE |
|---|---|---|---|---|
| round dab, honeycomb paper | 1.66 | 8.04 | 4.15 | 8.93 |
| toned wove paper | 1.33 | 7.93 | 2.89 | 8.85 |
| tip 2.2× | 1.16 | 8.78 | 2.93 | 9.40 |
| **toned wove + tip 1.6× (kept)** | **0.95** | 8.27 | **2.51** | 9.14 |
| toned wove + tip 2.2× | 0.94 | 8.59 | 2.33 | 9.42 |

Single-seed runs: streaks (0.3, 0.6) did not help (1.73, 1.83 against 1.66), and a softer tooth (0.6, 0.3) made it worse (2.14, 2.23: the texture turned too line-like). Both start off.

**Confirmed in the bench page.** The stick was calibrated: softness 0.85 kept; one layer goes 70% of the way; test inks ΔE 5.1 corrected, 14.8 as is. Degas's charcoal hand, calibrated settings, sheet feedback:

| | character towel | character dancers | ΔE towel | ΔE dancers |
|---|---|---|---|---|
| round dab, honeycomb | 2.02 | 4.61 | 8.0 | 8.4 |
| **stick** | **1.00** | **2.61** | 8.5 | 8.9 |

On the towel the stick's marks now sit inside the corpus's own range (its sheets against each other: median 0.76, max 1.95), at a cost of about 0.5 ΔE. On the dancers they are much closer but still outside it. What remains there is still the marks being less line-like than Degas's (coherence −5.1) and less parallel (hatching −4.1). Hatching is the hand's business more than the medium's.

### Hatching: what the hand changes, and what actually moved it (2026-11-26)

**The gap.** With the stick pastel, the dancers were still far from Degas's marks, mainly by being less parallel (hatching z −4.1) and less line-like (coherence −5.0). All runs below: Degas's charcoal hand, stick pastel, bench scale, three seeds, `tools/medium_trial.mjs`.

**New colour-hand options** (`bench/colour-hand.mjs`; off by default, kept because each answers a question):

- `hatch`: a preference for hatching marks (set angle, several lines), like the engine's per-medium `prefer`. When it is on, the hatching marks are always among the marks weighed for a stroke: the engine weighs only the marks that have been working plus two at random, so a little-used hatching mark was hardly ever tried.
- `steady`: hatching keeps the mark's own slant with a small wobble (the engine's `steadyHatch`, as Cézanne's hand uses).
- `massAngle` and `massCoh`: where the picture has little structure, a stroke runs straight at a set slant instead of following the forms.

**`tools/hatching.py`** measures a corpus's hatching: windows where the marks run parallel (orientation agreement over 0.6 in 16 px, top third by edge energy). In each it reads slant, spacing (autocorrelation across the marks), run length (along them, while the window-level direction holds) and line width. Degas's pastels (6,235 windows on 20 sheets):

- about 26% of each sheet hatched;
- slant near vertical (mode −85°);
- lines about 14 px apart (IQR 8 to 26) and 6 px wide;
- runs about 49 px long.

The hand's own hatching marks, learned on charcoal sheets, are 20 to 40 px long with lines about 2 px apart. `add` writes a "measured hatching" mark with the corpus's proportions into a copy of a hand: `hands-taught/degas-charcoal-hatching.hand.json`. Its origin says measured, not learned.

**Dancers, mean of three seeds:**

| setting | hatching strokes | hatch z | coherence z | character | ΔE |
|---|---|---|---|---|---|
| as taught (2,000 strokes) | 0% | −4.05 | −5.00 | 2.51 | 9.14 |
| hatch ×2 or ×4, steady or not | ≤ 1.4% | −3.8 to −4.1 | about −4.9 | 2.40 to 2.51 | 9.2 to 9.3 |
| measured hatching mark, hatch ×2 | 3.6% | −3.95 | −4.73 | 2.39 | 9.21 |
| measured hatching mark, hatch ×4 (+ steady) | 8 to 9% | −4.4 to −4.5 | −5.4 to −5.5 | 2.81 to 2.90 | 9.3 to 9.4 |
| masses at −85° (coherence below 0.15 / 0.3 / 0.5) | 0% | −4.0 / −4.0 / −3.9 | about −5 | 2.53 / 2.59 / 2.49 | 9.35 / 9.44 / 9.65 |
| 1,000 strokes | 0% | −4.34 | −5.63 | 2.92 | 9.91 |
| 4,000 strokes | 0% | −3.55 | −4.14 | 2.20 | 8.88 |
| **7,000 strokes** | 0% | **−3.19** | **−3.55** | **2.05** | **8.77** |

(500 strokes measured character 1.82 but ΔE 14.6: an unfinished sheet with much bare paper, not a better one.)

**Towel at 7,000 strokes:** character 0.83 (2,000 strokes: 0.95), hatch z −0.65 (−1.49), coherence z −0.97 (−2.17), ΔE 8.03 (8.27). Degas's own sheets against each other measure a median of 0.76.

**Reading:**

- **Hatching marks are not where the parallelism comes from.** Neither a preference for them, nor a steady slant, nor a mark with Degas's measured proportions, nor straight-ruled masses moved the hatching score. A strong preference made it worse.
- **Layering does.** More strokes over each other build parallel, line-like fields, and colour error falls with it. Up to 7,000 strokes, more was better on both pictures and both counts.
- **The bench now gives the CPU media 6,000 strokes by default** (the wet media keep 1,200, because they play in real time). About 40 s for 7,000 strokes headless.
- The 7,000-stroke result was measured headless (the harness reproduces the bench page). The bench-page run was not completed, because the preview was closed.

### Measuring the wet media: the bench page headless, and a refresh-rate fix (2026-11-26)

The Node harness (`tools/medium_trial.mjs`) runs only the CPU media, because Node has no WebGL. Watercolour, ink wash, oil, acrylic and knife had been measured only on the bench page by hand.

**New tools:**

- `tools/headless.mjs`: opens the bench page in headless Chrome (the installed Chrome; its DevTools protocol over Node's own WebSocket, no dependencies) with its own server on a free port, and evaluates expressions in the page. Here it gets real WebGL2 on the GPU (ANGLE Metal, float buffers). `DPR=2` and `FLAGS=...` set the pixel density and extra Chrome flags.
- `tools/bench_run.mjs <jobs.json> <out dir>`: runs learned-hand drawings on the bench page itself: medium, hand, picture, seed, strokes, ink mode, lay-in, calibration mode and settings. A medium is calibrated once, and the calibration is kept in `<out dir>/cal/`. Each drawing's picture area is saved as a PNG, and its receipt as a line of `runs.jsonl`. Finished jobs are skipped on a rerun.
- `bench/dev.js` gains `pick(id)`, `cal()` / `cal(obj)`, `calibrate()` and `png(crop)`; `dev.learn` takes `pal`, `chroma`, `sync`, `cal` and `seed`. The colour hand's seed can now be set (`bench.seed`; 11 when unset), and the receipt records it.

**Checks against what was known:**

| | headless bench page | before |
|---|---|---|
| pastel, Degas charcoal on the towel, seed 11, 6,000 strokes: ΔE | 7.67 | 7.73 (Node harness, same seed) |
| the same: character distance from the Degas pastel corpus | 1.43 | 1.33 (Node harness; seed spread is about ±0.3) |
| pastel calibration, ΔE corrected | 2.33 | 2.3 |
| oil calibration, ΔE corrected | 0.53 | 0.5 |
| watercolour calibration: one layer goes; ΔE corrected | **87%; 1.22** | **67%; 6.9** (bench page) |

**The wet media depended on the screen's refresh rate.** All three engines simulated once per screen frame (watercolour's frame loop; Fluid Paint's tick for oil, acrylic and knife; inkwash's step). The bench page here runs at 120 Hz, headless Chrome at 60, so a stroke got twice the simulation on the page.

- **Refresh rate, not pixel density.** Headless at 2× density still laid watercolour at 87%. The page, held to 60 frames a second, laid it at 88%.
- **Fix:** `ticker()` in `bench/core.js` schedules the engine's next step 1/60 s after the last one, in frame timestamps, and skips the frames in between. Simulated against frame clocks, it gives 60 steps a second on 60, 90, 120 and 144 Hz screens, and every frame on a slower screen.
- **Measured after the fix:** on the 123 Hz page, watercolour, oil and ink wash stepped 60.1, 59.9 and 59.7 times a second; headless, 60.1, 60.0 and 60.2. The page's watercolour calibration is now 87%, ΔE 1.30 corrected (headless 1.22), with the same setting kept, in the same time: 137 s, where it had taken about 7 minutes.
- **A first version of the fix was wrong for watercolour.** It measured the 1/60 s from when the previous step finished, so any step longer than 2 ms skipped a frame, and watercolour ran at about 30 steps a second. It showed up because a same-seed watercolour run moved from 18.2 to 21.5, outside the repeat spread. Those runs are kept in `runs/superseded-watercolour-30hz/`.
- **What this changes in earlier numbers.** The watercolour and ink wash calibrations above, and the watercolour 16.0 in *What helps a drawing*, were made at 120 Hz. Recalibrated: watercolour ΔE 6.9 → 1.2 corrected, ink wash 15.9 → 4.3. The opaque media hardly moved: oil 0.53, acrylic 0.92, knife 1.79. A calibration saved in a browser before this change is stale for watercolour and ink wash: run *calibrate this medium* again.

**Baseline, the wet media headless** (`runs/wet-baseline/`): calibrated settings, colour hand, sheet feedback every 100 strokes, no lay-in, the bench's 1,200-stroke budget. Hokusai's brush for watercolour and ink wash; Van Gogh's reed pen for oil, acrylic and knife. Three seeds (11, 23, 37). ΔE is the finished sheet against the painting.

| medium | painting | ΔE mean | range | ΔL | Δchroma | hand's strokes | seconds |
|---|---|---|---|---|---|---|---|
| watercolour | Cézanne | 18.0 | 17.9–18.1 | −5.5 | −3.1 | 773–940 | 80 |
| watercolour | Gauguin | 19.8 | 19.6–19.9 | −5.0 | −3.5 | 661–767 | 70 |
| ink wash | Cézanne | 34.4 | 34.0–34.7 | −26.0 | −9.4 | 410–475 | 102 |
| ink wash | Gauguin | 33.6 | 33.1–33.9 | −22.4 | −11.9 | 404–434 | 96 |
| oil | Cézanne | 18.4 | 18.3–18.7 | +11.3 | −6.5 | 1,200 | 141 |
| oil | Gauguin | 22.7 | 22.6–23.0 | +12.7 | −7.4 | 1,200 | 144 |
| acrylic | Cézanne | 16.5 | 16.2–16.8 | +8.8 | −6.5 | 1,200 | 136 |
| acrylic | Gauguin | 20.7 | 20.7–20.7 | +11.1 | −7.5 | 1,200 | 139 |
| knife | Cézanne | 17.3 | 17.1–17.5 | +7.2 | −5.2 | 1,200 | 143 |
| knife | Gauguin | 20.7 | 20.5–20.9 | +10.0 | −1.8 | 1,200 | 140 |

**Same seed, run again** (`runs/wet-repeat/`, `runs/wet-fix/`; Cézanne, seed 11): watercolour 17.96, 18.04, 18.58, 18.62, 18.79; oil 18.08, 18.31, 18.57, 18.63. The wet media do not repeat exactly at a fixed seed: they play in real time, so what the hand sees at each look depends on timing. Same-seed spread (0.83 for watercolour, 0.55 for oil) is larger than the spread across the three seeds (0.26 and 0.37), so seeds are not the main source of variation for these media.

**Readings:**

- **Two directions of error.** The transparent media come out too dark: ink wash by 22–26 L*, watercolour by about 5. The opaque media come out too light: oil, acrylic and knife by 7–13 L*, with bare canvas showing at 1,200 strokes. The bench gives the CPU media 6,000.
- **Ink wash stops early.** The hand stops by itself at 400–475 of its 1,200 strokes, with the dark masses near black. Its calibration (ΔE 4.3) reads the core of single marks, so overlap and bleed are the likely source of the extra dark, not yet measured. The sheet feedback can show the hand where it is too dark, but no stroke lightens.
- **The medium-against-hand figure is small for every wet medium (0.7–3.1).** That is partly by construction: with feedback on, the hand's own picture is reset to the real sheet at every look. The painting comparison is the independent check.
- **Not yet measured for the wet media: character.** There is no watercolour, ink or oil corpus to score against. Teaching through a wet medium is also still open: that needs saving and restoring a WebGL engine's state, which only the CPU media's typed arrays allow now.

### A watercolour corpus: Winslow Homer (2026-11-26)

**Corpus** (`corpus/homer-watercolour/`, 15 MB; `books/homer-watercolour/`, ho-01 to ho-20 in date order). 20 of Homer's watercolours, 1880–1904, public domain or CC0 at source, attributed to Winslow Homer without qualification:

- 11 from the Art Institute of Chicago, 7 from the Met, 2 from Cleveland;
- Tynemouth and Gloucester, Prout's Neck, the Adirondacks, the Bahamas, Bermuda and Florida.

How it was built and chosen:

- **Candidates:** `tools/medium_candidates.py`, a generalised copy of the pastel finder, takes a medium word. It found 54 Homer and 54 Sargent watercolour candidates (`corpus/candidates-homer-watercolor.json`, `candidates-sargent-watercolor.json`). Homer was chosen: Sargent's sheets more often mix gouache, wax resist or printed paper into the image.
- **Left out:** graphite drawings heightened with white, the 1873 Gloucester sheets where gouache carries much of the image, and sheets mainly in opaque watercolour.
- **Cropped:** *Fishing Boats, Key West*, 1–2% at each edge, to remove the black border of its photograph.
- **Held out for testing:** *Hurricane, Bahamas* (the Met, 1898), in `corpus/homer-watercolour-heldout/` and `books/homer-watercolour-heldout/`.
- **Tools:** fetched with `../hands/tools/build_corpus.py`, booked with `../hands/tools/build_book.py`, as for Degas. Every sheet was looked at.

**Character against Homer** (`tools/character.py books/homer-watercolour ...`; `runs/homer-character/vs_homer.json`):

| image | distance from the Homer corpus |
|---|---|
| Homer's own sheets, each against the other 19 | median 0.86, max 1.56 |
| *Hurricane, Bahamas* (held out) | 0.95 |
| Gauguin, Cézanne (the oil paintings themselves) | 1.44, 1.57 |
| bench oil / acrylic (Van Gogh's hand, Cézanne) | 1.83 / 1.75 |
| **bench watercolour** (Hokusai's hand; Cézanne / Gauguin, 3 seeds each) | **2.02–2.08 / 2.17–2.28** |
| bench ink wash (Hokusai's hand, Cézanne) | 2.81 |

- **The bench watercolour is further from Homer than the oil paintings it copies are.** Its furthest descriptors (the top three on most runs):
  - finest detail (band 1, z about −4): too little at the 1 px scale;
  - lightness range (value spread, z about +3): too much contrast, which agrees with the 5 L* too-dark result;
  - broken colour (chroma fine, z about −3): flat colour where Homer's varies within a wash.
- **Between two masters' media the measure separates only moderately.** Degas's pastels against the Homer corpus score a median of 1.04 (range 0.64–2.78); Homer's watercolours against the Degas corpus, 1.14 (0.65–1.61). As a ranking, a corpus's own sheets come out closer than the other master's sheets with AUC 0.70 (Homer corpus) and 0.77 (Degas corpus). It tells a real sheet from the bench's output far more clearly (2.0 and up, against about 0.9) than it tells Homer's watercolour from Degas's pastel.

### A Homer watercolour hand (2026-11-26)

**A watercolour medium for the engine** (`bench/engine-media.mjs`). The Hands engine has no watercolour medium, and a hand's medium decides what marks a place can suggest it learn. Tiepolo's pen-and-wash medium is the closest, but its edges are reed-pen lines, which Homer rarely uses. So `homer` is written here and registered into the engine copy's medium table when the module is imported. `learned/engine` stays as synced, and the worker, the colour hand and `handInk` import it.

It proposes:

- **for edges:** a brushed edge, a small loaded accent, dry brush dragged along, and a shadow washed along an edge;
- **for masses:** a broad pale wash, a middle wash, a dark wash dropped in wet, and dry brush across a mass.

It was written from looking at the corpus, not measured from it.

**Teaching.** `tools/teach_hand.mjs ... homer colour-glaze` is the colour teaching with the glaze model on, so each stroke filters the sheet as transparent watercolour does. The result, `hands-taught/homer-watercolour.hand.json`, has 17 marks, 15 of them learned, on 7 of the 20 sheets. Use is mostly washes: the broad pale wash (7,641 uses), a pale wash (1,636), a narrow wash (1,437) and a broad wash (1,143). Two dry-brush marks were learned but are rarely used (20 and 10 uses). It took 17 to 46 s a sheet.

**Test.** The held-out *Hurricane, Bahamas* and Cézanne's still life, drawn by the Homer hand and by Hokusai's brush hand (the hand the wet baseline used); three seeds each (`runs/homer-hand/`). Character is distance from the Homer corpus, lower is closer.

| | Hurricane ΔE | Hurricane character | Cézanne ΔE | Cézanne character |
|---|---|---|---|---|
| **the hand's own picture** (no medium; `tools/hand_render.mjs`) | | | | |
| Homer hand | **10.7** | 1.55 (1.52–1.57) | **15.9** | 1.81 (1.73–1.87) |
| Hokusai hand | 12.3 | 1.50 (1.49–1.52) | 16.9 | 1.79 (1.76–1.81) |
| **through the bench watercolour** (calibrated, sheet feedback every 100 strokes) | | | | |
| Homer hand | 16.5 (16.0–17.0) | **1.86** (1.80–1.89) | 21.5 (21.2–21.9) | 2.29 (2.23–2.38) |
| Hokusai hand | **15.8** (15.4–16.0) | 1.96 (1.88–2.04) | **18.4** (17.9–18.9) | **2.11** (2.09–2.16) |

**Readings:**

- **On its own, the Homer hand paints both pictures closer in colour** (by 1.6 and 1.0 ΔE). It stops by itself at 1,024 to 1,074 strokes; Hokusai's runs to the 1,200 cap.
- **By character the two hands' own pictures are indistinguishable** (within 0.05). They differ in which descriptors are off. On *Hurricane* the Homer hand is closer on lightness range (z 1.1 against 1.9) and broken colour (−0.6 against −1.4), and further on the finest detail (band 1, −3.4 against −2.6): broad washes leave less fine detail.
- **Through the bench watercolour the Homer hand's colour lead goes.** It lays fewer strokes (445 to 520, against 820 to 960) and the sheet comes out darker (Cézanne ΔL −11.1 against −5.7). On *Hurricane* its character is slightly closer (1.86 against 1.96, ranges touching); on Cézanne it is further.
- **The medium adds about 0.3 to 0.5 to character for both hands.** Through it, both are furthest on the same descriptors: finest detail (band 1, about −4) and broken colour (chroma fine, about −3). Those gaps are the bench watercolour's, whatever the hand.
- **Not measured yet: why the Homer hand's washes go dark in the medium.** One candidate is that the hand's glaze model expects a pale wash to build up over several layers, while the calibrated watercolour lays 87% of the way to its ink in one.

### Improving the watercolour (2026-11-26)

**What was wrong, seen close up.** Homer lays each wash on dry paper: hard edges, flat interiors, paper left between shapes. The bench watercolour laid each stroke into a still-wet sheet, so everything bled into soft, dark masses. Two causes:

- **The engine keeps a sheet wet for 2 + (1 − drying) × 16 s of simulation.** At the default drying of 0.4 that is about 12 s, while the hand lays several strokes a second.
- **The calibration keeps full pigment** (load 1), the best setting for a single swatch, which lays 87% of the way to its ink in one layer. A drawing's overlapping layers pile up dark from there.

**Sweeps.** Homer hand on *Hurricane*, two seeds each (`runs/wc-sweep`, `wc-sweep2`, `wc-sweep3`; `tools/sweep_table.py` summarises a folder). Character is distance from the Homer corpus. The calibrated setting before: ΔE 17.1, ΔL −8.4, character 1.86.

| change | ΔE | ΔL | character | |
|---|---|---|---|---|
| paper: rough / hot / khadi | 17.3 / 16.4 / 17.5 | −9.0 / −7.7 / −9.1 | 2.12 / 2.23 / 1.73 | |
| granulation 0.9 | 16.8 | −7.6 | 1.76 | the only change that moved fine detail (band 1, −4.2 → −3.4) |
| tide line 0.9 / bleed 0.8 / flow 0.75 / water 0.6 | 18.3 / 16.1 / 17.8 / 17.1 | | 1.88 / 1.75 / 1.82 / 1.67 | |
| **pigment 0.6** | **14.8** | +4.7 | **1.54** | the hand runs to its 1,200 strokes |
| drying 1.0 (at full pigment) | 23.0 | −16.6 | 1.94 | darker |
| dry the sheet every 25 / 10 strokes | 26.5 / 27.8 | −19.9 / −21.7 | 2.05 / 2.10 | darker still |
| **pigment 0.6 + drying 1.0** | **12.7** | −0.7 | **1.32** | |
| … + pigment 0.5 / 0.7 instead | 13.6 / 13.2 | | 1.27 / 1.47 | |
| … + granulation 0.9 / bleed 0.8 | 13.2 / 12.9 | | 1.55 / 1.35 | |
| **… + khadi paper** | **12.7** | −1.9 | **1.10** | broken colour closer (chroma fine −2.3 → −1.5) |

- **Wet-on-dry, the engine's own Dry step every N strokes** (new setting *dry every N strokes*, default 0 = never), made every combination worse. It fixes each layer, so the darks build faster. It stays available, off.
- **Quick drying helps only with less pigment.** On its own it makes the sheet darker. With pigment 0.6, each wash sets before the next lands, and the layers no longer pile up dark.

**Confirmed on pictures and a hand these settings were not tuned on** (`runs/wc-confirm/`; three seeds; *Hurricane* with a third seed only). A = pigment 0.6 + drying 1.0; K = A + khadi paper.

| | old (calibrated) | A | K |
|---|---|---|---|
| Homer hand, Cézanne: ΔE / character | 21.5 / 2.29 | **16.2** / 1.78 | 17.2 / **1.70** |
| Hokusai hand, Cézanne | 18.4 / 2.11 | **16.3** / 1.65 | 17.0 / **1.57** |
| Hokusai hand, Gauguin | 19.8 / 2.23 | 17.3 / 1.85 | **16.9** / **1.76** |
| Homer hand, Gauguin | not run | 18.2 / 2.00 | **18.0** / **1.92** |
| Homer hand, *Hurricane* (seed 37) | 16.5 / 1.86 (3 seeds) | 12.7 / 1.30 | **12.6** / **1.18** |

- **Both beat the old setting in every condition**, by 1.4 to 5.3 ΔE and 0.4 to 0.7 in character.
- **K is closer in character in all five conditions** (by 0.08 to 0.12). It is mixed on colour: about 1 ΔE worse on Cézanne, slightly better on Gauguin and *Hurricane*. K was kept.
- **For scale:** Cézanne's painting itself scores 1.57 against the Homer corpus. Hokusai's hand drawing it in the bench watercolour now scores the same.

**Now the bench's watercolour setting for drawings.** A medium can declare `drawingParams`: settings measured end to end on whole drawings. They are applied over the calibration's swatch setting whenever calibrated settings are on (the default). Watercolour's are pigment 0.6, water 0.25, drying 1.0, khadi paper. The panel says so, the receipt records them as `learned.drawing_settings`, and *correct inks: no* turns them off. The five test strokes and the calibration itself are unchanged.

**Still off, for every hand** (z against the Homer corpus): the finest detail (band 1, about −3.5) and broken colour (about −1.5 on *Hurricane*, −3 on Gauguin). Granulation is the only setting that reached the finest detail, and it cost more than it gave. Homer's crisp brushed edges are probably the larger part of that gap, and they belong to the hand's marks as much as to the medium.

### Crisp edges (2026-11-27)

**A measure of edges** (`tools/edges.py`). At up to 3,000 of a sheet's strongest edges (the top 3% of gradient, thinned to ridges; read at 600 px, as character reads), the lightness profile is taken across the edge. Its width is measured from 10% to 90% of the way between its dark and light sides. Reported: the median width, and the share of edges narrower than 2 px ("crisp").

| | crisp edges | median width |
|---|---|---|
| Homer corpus, 20 sheets | 15.2% (sheets 6.5–28.3%) | 4.0 px |
| *Hurricane* (held out) | 22.9% | 2.75 px |
| Degas pastel corpus | 8.8% | 5.25 px |
| Cézanne / Gauguin paintings (the bench's targets) | 14.3% / 10.5% | 3.25 / 3.5 px |
| bench watercolour, drawing settings above, Homer hand: *Hurricane* / Cézanne / Gauguin | 6.1% / 3.2% / 2.9% | about 4 px |
| the Homer hand's own picture (no medium), *Hurricane* | 1.6% | 7.25 px |

- **Median width hardly separates a Homer sheet from the bench's output; the share of crisp edges does.** Homer has 2.5 to 5 times as many.
- **Photo resolution does not explain it.** Across the corpus, crisp share does not follow source size (Spearman ρ 0.08, 843 to 2,400 px). The crispest sheets are the late Caribbean ones (17–28%), *Hurricane*'s period.
- **The crispness the bench has comes from the medium.** The hand's own picture is softer still.

**Tried:**

- **Brush marks laid drier than washes.** New setting *water in brush marks*; strokes now carry their mark's kind (brush, wash ...) to the medium. At brush water 0.05 and 0.1, crisp edges *fell* to 4.5–4.7%, and less water everywhere (0.1) to 3.1%. In this engine hard edges come from tide lines, where pigment gathers as a wash dries, not from a dry brush. The setting stays, off (−1).
- **Brush tips** (instead of *auto*, which mostly picks the soft round): flat 5.1%, filbert 7.5%. No gain in character either.
- **Tide line 0.9 with bleed 0.2:** crisp edges 6.2% → 7.2%, and the best fine detail and broken colour so far on *Hurricane*.
- **A hand that pays for edges:** `homeredge` in `bench/engine-media.mjs` is the same watercolour medium with edges priced as in a brush-line medium (μ 2.4, as Hokusai's) and no preference for washes. Taught the same way, it made `hands-taught/homer-watercolour-edges.hand.json`: 15 marks; brush marks 17% of its uses (the first Homer hand: 11%).

**Confirmed** (`runs/edge-confirm/`; three seeds; against the drawing setting before, from `runs/wc-confirm/`): with the tide line at 0.9 and bleed at 0.2,

| | before: ΔE / character / crisp | now: ΔE / character / crisp |
|---|---|---|
| Homer hand, Cézanne | 17.2 / 1.70 / 3.2% | 17.3 / **1.47** / **5.0%** |
| Homer hand, Gauguin | 18.0 / 1.92 / 2.9% | 18.1 / **1.74** / **3.5%** |
| Hokusai hand, Cézanne | 17.0 / 1.57 / 4.6% | 17.0 / **1.48** / **4.8%** |
| Hokusai hand, Gauguin | 16.9 / 1.76 / 3.2% | 17.1 / **1.57** / **4.0%** |
| Homer hand, *Hurricane* | 12.6–13.2 / 1.18–1.27 / 6.1–6.2% | 13.2 / **1.10** / **7.3%** |
| edge-priced Homer hand: *Hurricane* / Cézanne / Gauguin | | 13.0 / 1.23 / 4.9%; 16.8 / 1.51 / 4.5%; 17.3 / 1.60 / 4.3% |

- **Character is closer in all five conditions (by 0.08 to 0.23); crisp edges rise a little; colour hardly moves (within 0.5 ΔE).** Tide line 0.9 and bleed 0.2 are now part of watercolour's drawing settings.
- **The edge-priced hand is no crisper than the first Homer hand** (4.3–4.9% against 3.5–7.3%). It is a little closer in character on Gauguin and further on *Hurricane*. It stays on the hand menu for comparison.
- **The crisp-edge gap stays:** 3.5–7.3% against Homer's 15% and the paintings' own 10–22%. Neither the medium's settings nor the hand's pricing closed it, and the hand's own picture is softer than what the bench lays. What is left is in how the engine forms a wash's edge, which no setting here reached.
- **One job hung the page,** once in about 300 runs. `tools/bench_run.mjs` now abandons a job after 20 minutes (`JOB_MIN`), reopens the page and tries once more.

### Pinned edges: a copy of the engine (2026-11-27)

The crisp-edge gap was in how the engine forms a wash's edge, so the engine was copied and changed: `vendor/watercolour-pinned/engine.js` (MIT, with its LICENSE), driven by `media/watercolour-pinned.js`, on the menu as *Watercolour, pinned edges*. `vendor/watercolour/engine.js` and *Watercolour* are untouched. Each change is a control that at 0 leaves the upstream engine exactly; with all three at 0 the copy drew Homer hand × Cézanne at ΔE 17.30 / character 1.48 / crisp 4.4% (three seeds), against upstream's 17.32 / 1.47 / 5.0%. Everything in this section was measured with pigment stored at half float, as upstream; the next section ("Exact pigment") finds that this GPU loses pigment in that storage and revises the account of where the edges come from.

**A swatch for edges, apart from any hand** (`tools/edge_swatch.mjs`, `tools/swatch_edges.py`). One sheet: six strokes on dry paper (washes of half-width 20, 12 and 7 px; brush marks 4, 2.5 and 1.5), each dried before the next, and three wet-into-wet crosses. `swatch_edges.py` reads the lightness profile straight across each stroke and reports the 10–90% width of its edges and the share under 2 px. (`edges.py` on this sheet reads mostly the paper's relief.) Two runs of the same setting differ by about 0.5 px and a few points of share.

**Where the soft edge comes from.** Not from water creeping into dry paper, and not from the dab's soft fringe: each was changed alone and the swatch did not move. A stroke is a row of overlapping round dabs whose pigment is added, so its cross-section is the dome of a chord, with a 10–90% edge about 0.56 of its half-width wide (about 11 px on the 20 px wash, as measured).

**The three changes:**

- **Pinned front** (`pin`, in the water's spreading step): water spreads only between texels already wet, so dry paper stays dry unless a brush wets it. Alone, no change on the swatch (w12: 5.5 px, 6% crisp); one drawing with it alone (Homer hand × *Hurricane*) at ΔE 13.3. (In drawings with exact pigment, the pin is what raises the crisp share: next section.)
- **Hard rim** (`rim`, in the dab): the footprint's faint fringe cut and its faint interior raised. Alone or with the pin, no change (w12: 5.6–6.0 px, 1–3% crisp). Off in the medium.
- **Puddle mixing** (`pool`): pigment evens out within standing water, so a stroke dries flat instead of dome-shaped, and with the front pinned it dries to a hard edge. With the pin, on the swatch: w12 6.25 → 3.5 px, crisp 5% → 25%; w7 crisp 4% → 13%; the 20 px wash stays soft (11.75 px). The wet-into-wet crosses still bleed into each other where they meet. (With exact pigment this swatch gain mostly goes: next section.)

**An instability, found by the held-out run.** Puddle mixing was first written into the engine's own pigment step. Tuned on Homer hand × Cézanne it was stable, but Homer hand × *Hurricane* blew up into saturated false colour in all three seeds (ΔE 47–50; `runs/pinned-confirm/`). Run alone (`runs/pinned-isolate/`), the pool did it (ΔE 56.9) and the pin did not (13.3). Making each face's rate symmetric did not fix it (`runs/pinned-isolate2/`). The cause: that step takes its diffusion from the pigment as it was before advection, after advection has already carried it, so where the flow is strong a large rate gives a texel a negative weight. Puddle mixing is now its own pass after the pigment step (`poolFS`): pure diffusion at the lower of each pair's rates, at most 0.15 a face, so it moves pigment and cannot amplify it. The pigment step is upstream's again. The tuning rows in `runs/pinned-sweep*/` used the first version.

**Confirmed** (`runs/pinned-confirm2/`; three seeds; drawing settings as *Watercolour*'s plus pin 1, pool 1; against `runs/edge-confirm/`):

| | before: ΔE / ΔL / character / crisp | pinned edges, half-float pigment: ΔE / ΔL / character / crisp |
|---|---|---|
| Homer hand, Cézanne | 17.3 / −1.3 / 1.47 / 5.0% | 16.7 / +0.7 / **1.34** / **10.8%** |
| Homer hand, Gauguin | 18.1 / −0.0 / 1.74 / 3.5% | 17.4 / +1.7 / **1.55** / **11.2%** |
| Homer hand, *Hurricane* | 13.2 / −2.7 / 1.10 / 7.3% | 12.9 / +0.4 / **0.91** / **17.4%** |
| edge-priced Homer hand, Cézanne | 16.8 / −0.5 / 1.51 / 4.5% | 16.5 / +1.6 / **1.35** / **13.1%** |
| edge-priced Homer hand, Gauguin | 17.3 / +0.5 / 1.60 / 4.3% | 16.3 / +3.0 / **1.47** / **10.9%** |
| edge-priced Homer hand, *Hurricane* | 13.0 / −2.2 / 1.23 / 4.9% | 12.5 / +0.2 / **1.03** / **14.2%** |
| Hokusai hand, Cézanne | 17.0 / +2.1 / 1.48 / 4.8% | 16.8 / +4.0 / **1.31** / **12.5%** |
| Hokusai hand, Gauguin | 17.1 / +2.8 / 1.57 / 4.0% | 16.9 / +5.0 / **1.37** / **14.2%** |
| Hokusai hand, *Hurricane* | 12.7 / +0.7 / 1.25 / 5.7% | 12.6 / +2.0 / **1.06** / **15.0%** |

- **In all nine conditions character is closer (by 0.13 to 0.20), crisp edges are 2.2 to 3.6 times as many (10.8–17.4%, against Homer's 15.2% and the paintings' own 10.5–22.9%), and ΔE is lower (by 0.1 to 1.0).** Only Homer hand × Cézanne was used for tuning; the other eight were held out.
- **The sheets are lighter** (ΔL up by 1.3 to 3.1). The calibration shows why: the medium lays a paler patch (ΔE as laid 18.3, against 9.6), and after correction the darkest and strongest inks are out of reach (fit ΔE 6.0, against 1.2; black still 7.5 L light, burnt orange 14 ΔE off). The cause was found next: pigment lost in storage.
- **Still off:** the finest detail (band 1, −2.4 to −3.3, about as before) and broken colour.
- **On the bench:** *Watercolour, pinned edges* is a separate medium; *Watercolour* is unchanged and stays the upstream engine. Its drawing settings are now those of the next section.

### Exact pigment (2026-11-27)

**Why the pinned medium laid pale** (`tools/pigment_probe.mjs`: one calibration swatch, then the engine's pigment texture read directly). Edge darkening in the display was not it (its factor over the patch core is 1.01–1.04 in every setting). The pigment itself was gone: about 12% less over the sheet with puddle mixing, the same area. Tracked through the strokes and drying, pigment drains away while the sheet is wet in every setting, the upstream engine included: from the last stroke to dry, a patch lost 25% (upstream), 21% (pinned) and 31% (pinned with puddle mixing). It stops only when nothing moves pigment. The pool pass alone, on a frozen sheet over the whole sheet, lost 3% per 100 passes although its arithmetic is conservative.

**The cause: this GPU truncates half floats.** The engine stores pigment as half floats (one step is 1/128 at a value of 10). Written to a half-float texture here (Chrome, ANGLE on Apple Metal), 10.002, 10.006 and 10.0075 all come back 10.0, and the same on the negative side: rounding toward zero, not to nearest. So every pass that changes a texel's pigment loses on average half a step. The calibration has been compensating for this all along in *Watercolour*.

**The change:** the engine copy can store pigment (mobile and fixed) at 32-bit float (constructor option `floatInk`; only where the GPU renders to and filters 32-bit textures; undo history stays half). The pinned medium turns it on. Loss from last stroke to dry: −0.1 to −0.3%. The patch core reads L 34–36 instead of 50–59, and with exact pigment puddle mixing no longer lightens it (L 36.0 with, 35.7 without).

**It revises the account of the edges.** On the swatch with exact pigment, puddle mixing hardly moves the edges (w12 5.9 px, 8% crisp, against 5.75–6.0 px, 2–4% with it off); the 3.5 px / 25% measured before came with the truncation. The probable mechanism: in a flat interior the pool's changes are below one step and are dropped without loss, at the edge they are large and each write is truncated, so pigment drifting into the fringe is eaten. That would also make the half-float medium draw differently on a GPU that rounds to nearest. In drawings (exact pigment, pigment 0.45, Homer hand × Cézanne, three seeds; `runs/float-ablate/`, `runs/float-sweep/`, `runs/float-confirm/`):

| | ΔE | ΔL | character | crisp |
|---|---|---|---|---|
| no pin, no pool | 16.76 | −0.4 | 1.39 | 5.6% |
| pin only | 16.68 | −0.4 | 1.30 | 9.5% |
| pin and pool (sweep; confirm) | 16.16; 16.13 | +0.7; +0.7 | 1.36; 1.31 | 8.2%; 10.0% |

- **The pinned front is what raises the crisp share in drawings** (5.6% → 9.5%), where strokes are laid beside and over each other; on the swatch's separate strokes it showed nothing.
- **Puddle mixing adds no crispness; it lowers ΔE by about 0.5.** Both stay on.
- **Pigment for drawings is now 0.45** (`runs/float-sweep/`, tuning condition: 0.6 gave ΔE 17.72, ΔL −3.5; 0.45 gave 16.16, +0.7; 0.3 gave 16.87, +4.3).

**Calibration** (load 1, water 0.25, as before): ΔE as laid 4.1 (half-float pinned 18.3, *Watercolour* 9.6), fitted 0.62 (6.03, 1.22); black within 1.5 L (7.5 light before), worst ink 1.5 ΔE (14.1).

**Confirmed** (`runs/float-confirm/`; three seeds; exact pigment, pin 1, pool 1, pigment 0.45; against `runs/edge-confirm/` and `runs/pinned-confirm2/`):

| | *Watercolour*: ΔE / ΔL / character / crisp | half-float pinned | exact pigment |
|---|---|---|---|
| Homer hand, Cézanne | 17.3 / −1.3 / 1.47 / 5.0% | 16.7 / +0.7 / 1.34 / 10.8% | **16.1** / +0.7 / **1.31** / 10.0% |
| Homer hand, Gauguin | 18.1 / −0.0 / 1.74 / 3.5% | 17.4 / +1.7 / 1.55 / 11.2% | **16.9** / +2.3 / **1.53** / 10.0% |
| Homer hand, *Hurricane* | 13.2 / −2.7 / 1.10 / 7.3% | 12.9 / +0.4 / 0.91 / 17.4% | **12.0** / −0.8 / **0.83** / 14.2% |
| edge-priced Homer hand, Cézanne | 16.8 / −0.5 / 1.51 / 4.5% | 16.5 / +1.6 / 1.35 / 13.1% | **16.3** / +2.1 / 1.35 / 9.4% |
| edge-priced Homer hand, Gauguin | 17.3 / +0.5 / 1.60 / 4.3% | 16.3 / +3.0 / 1.47 / 10.9% | **16.2** / +3.1 / **1.43** / 10.8% |
| edge-priced Homer hand, *Hurricane* | 13.0 / −2.2 / 1.23 / 4.9% | 12.5 / +0.2 / **1.03** / 14.2% | **12.0** / +0.2 / 1.11 / 10.8% |
| Hokusai hand, Cézanne | 17.0 / +2.1 / 1.48 / 4.8% | **16.8** / +4.0 / 1.31 / 12.5% | 16.9 / +4.5 / **1.30** / 10.2% |
| Hokusai hand, Gauguin | 17.1 / +2.8 / 1.57 / 4.0% | 16.9 / +5.0 / **1.37** / 14.2% | **16.8** / +5.5 / 1.42 / 11.7% |
| Hokusai hand, *Hurricane* | 12.7 / +0.7 / 1.25 / 5.7% | 12.6 / +2.0 / **1.06** / 15.0% | **12.2** / +2.5 / 1.08 / 11.2% |

(bold: the best ΔE and the best character of the three in that row; the half-float pinned medium has the most crisp edges in every row)

- **Against *Watercolour*, in all nine conditions:** ΔE lower by 0.1 to 1.2, character closer by 0.12 to 0.27, crisp edges 1.9 to 2.9 times as many (9.4–14.2%; Homer's corpus 15.2%).
- **Against the half-float pinned medium:** ΔE lower in eight of nine (Hokusai hand × Cézanne +0.1); character within ±0.08; crisp share lower in all nine (by 0.1 to 3.8 points).
- **Lightness:** the medium now reaches the darks (calibration above). Drawings at pigment 0.45 are still 1.8 to 2.7 lighter than *Watercolour*'s; that is the pigment setting, chosen on ΔE (0.6 overshoots dark).
- **Still off:** finest detail (band 1, −2.3 to −3.3) and broken colour.
- **Water** was still at half float here; measured next.

### Water (2026-11-27)

**Does the wet field dry as set?** (`tools/water_probe.mjs`: one calibration swatch, then the wet field's total read every 0.5 s against the engine's own decay, which multiplies water by exp(−dt/τ) each step, τ = 2 + (1 − drying) × 16 s.) Water left after about 8 s, as a share of the start:

| | drying 1 (τ 2 s; the drawing setting) | drying 0.4 (τ 11.6 s; the panel default) |
|---|---|---|
| the engine's own decay | 0.016 | 0.49 |
| pinned front, half-float water | 0.019 | 0.33 |
| pinned front, 32-bit water | 0.021 | 0.38 |
| no pin, half-float water | | 0.46 |
| no pin, 32-bit water | | 0.53 |
| pinned front keeping water, half-float water | | 0.45 |
| pinned front keeping water, 32-bit water | 0.022 | 0.53 |

- **Truncation dries water too,** by about 13% at drying 0.4 (half against 32-bit), but hardly at drying 1, where water is gone in a few seconds either way (the pinned area's water above 0.03 ends at about 5 s in both).
- **The pinned front as first written leaked water** at its rim, by about a quarter at drying 0.4. It sampled neighbours 1.6 texels away, as upstream does; that sample is a blend of two texels, so at the rim it mixed dry paper into a value still counted as wet and pulled the rim's water down, with nothing receiving it. New switch *pinned front keeps water* (`pinExact`): pinned, neighbours are sampled one texel away, so each exchange is between two texels. With it and 32-bit water (constructor option `floatWet`), water follows the set decay as closely as without the pin.

**In drawings** (exact pigment, drawing settings, Homer hand × Cézanne, three seeds; `runs/water-sweep/`): keeping water 16.13 / 1.31 / 8.5% (ΔE / character / crisp), 32-bit water 16.19 / 1.33 / 8.8%, both 16.07 / 1.27 / 9.4%, against 16.13–16.16 / 1.31–1.36 / 8.2–10.0% before. All within the runs' own spread: at drying 1 neither changes the drawings. Both are on in the pinned medium, since they make the water dry at the rate set, which matters at slower drying (interactive painting at the panel's 0.4). Not rerun on the eight held-out conditions, given no change on this one.

**Through the medium's defaults** (`runs/water-check/`, one drawing, calibrated settings): the calibration chose water 0.4 and fits at ΔE 0.48 (as laid 5.2; black within 0.6 L, worst ink 1.0); the drawing reads ΔE 16.26 / character 1.26 / crisp 9.9%, and its receipt records the drawing settings with `pinExact`.

`tools/bench_run.mjs` jobs can now carry `pre`: a page expression run first, then a fresh sheet of the medium (used here to set `floatWet`).

**Held-out confirm, as it ships** (2026-11-28; `runs/pinned-final/`: the 27 jobs of `runs/float-confirm/` with `pinExact` 1 and the medium's default 32-bit water; `table.txt`). Against float-confirm (half-float water, no `pinExact`), condition by condition:

| hand × painting | ΔE | character | crisp |
|---|---|---|---|
| Homer × *Hurricane* | 12.14 (12.00) | 0.83 (0.83) | 14.6% (14.2%) |
| Homer × Cézanne | 16.20 (16.13) | 1.30 (1.31) | 9.0% (10.0%) |
| Homer × Gauguin | 16.97 (16.94) | 1.51 (1.53) | 10.7% (10.0%) |
| Homer, edges × *Hurricane* | 11.99 (12.02) | 1.02 (1.11) | 11.0% (10.8%) |
| Homer, edges × Cézanne | 16.21 (16.25) | 1.26 (1.35) | 10.6% (9.4%) |
| Homer, edges × Gauguin | 16.13 (16.18) | 1.33 (1.43) | 10.2% (10.8%) |
| Hokusai × *Hurricane* | 12.18 (12.15) | 1.02 (1.08) | 11.0% (11.2%) |
| Hokusai × Cézanne | 16.97 (16.93) | 1.25 (1.30) | 11.2% (10.2%) |
| Hokusai × Gauguin | 16.81 (16.84) | 1.35 (1.42) | 11.4% (11.7%) |

- ΔE within 0.14 everywhere; crisp share within ±1.2 points, either way.
- Character is closer to Homer in 8 of 9 and equal in the ninth, by 0.01–0.10. Each change is about the size of the runs' own spread, but the direction is the same in all eight.
- So the comparison with *Watercolour* in "Exact pigment" holds for the medium as it ships.

### Ink wash: exact (2026-11-28)

**Which other engines store fields as half floats.** Ink wash stores its mobile ink, its dried ink and its water as half floats (`media/inkwash-engine.js`, `initTargets`). Fluid Paint (oil, acrylic, knife) stores its paint and its brush's bristles as 32-bit floats; only velocity, divergence and pressure are half float (`vendor/fluidpaint/simulator.js`), so truncation there can slow the flow slightly but cannot drain paint. Only ink wash was checked further.

**A copy with 32-bit storage.** `tools/build_inkwash_exact.py` builds `media/inkwash-engine-exact.js` from the generated engine by exact, asserted replacements: switches `floatInk` (ink and dried ink at 32-bit) and `floatWet` (water at 32-bit), both off by default, which leaves the engine exactly, and a `targets()` accessor for probes. New medium *Ink wash, exact* (`media/inkwash-exact.js`, a copy of `media/inkwash.js`) drives it with both on. *Ink wash* and its engine are unchanged.

**Pigment kept** (`tools/inkwash_probe.mjs`: six pen lines across a 120 × 60 px block, optionally a water-brush wash over them; the absorbance summed over the whole sheet, mobile plus dried, from the last stroke to dried and fixed):

| | half float (upstream) | 32-bit |
|---|---|---|
| pen lines | −24.9% (−23.0 while drying, −2.4 in the 1.2 s fix) | −0.2% |
| pen lines, then a water-brush wash | −51.0% | −11.0% |
| water left at 10 s (the engine's decay sets 0.39) | 0.33 | 0.39 |

- The pen lines saturate at block scale either way (mean L\* 4.9 against 4.0). The washed block shows the loss: L\* 32.6 half, 17.4 at 32-bit.
- The 11% the 32-bit wash still loses is not storage. The engine's advection is not conservative: it carries ink through a velocity field masked to wet paper, which compresses and spreads. Not examined further.
- Ink only drains while wet: where the paper is dry the advection pass returns the stored value unchanged, so nothing is rewritten.

**Calibration** (each in the same session; `runs/inkwash-exact/cal/`): the upstream engine needed strength 2 (one layer lays 1.39 of the way to its ink; fit ΔE 3.18, black 3.1 L too dark, the earth and pink inks 6–7 L too dark). The exact engine fits at the default strength 1 (1.11 of the way; fit ΔE 2.31, every ink within 4.6 L, all but the red within 3.9).

**In drawings** (`runs/inkwash-exact/`; as `runs/wet-baseline/`: Hokusai's hand, calibrated settings, the hand sees the sheet, three seeds):

| | painting | ΔE mean | range | ΔL | hand's strokes |
|---|---|---|---|---|---|
| ink wash | Cézanne | 34.1 | 33.4–34.6 | −25.5 | 407–479 |
| ink wash, exact | Cézanne | 33.0 | 32.6–33.6 | −23.5 | 510–604 |
| ink wash | Gauguin | 33.6 | 33.4–33.8 | −22.3 | 400–443 |
| ink wash, exact | Gauguin | 32.4 | 32.1–32.7 | −20.0 | 456–523 |

- Exact storage improves both conditions (ΔE about 1.1 lower, 2.0 to 2.3 L lighter; the Gauguin ranges do not overlap, the Cézanne ones overlap by 0.2), and the hand draws about 20% more strokes before it stops.
- **Storage is a small part of why ink wash runs dark.** The sheets are still 20–24 L too dark against a calibration that is within a few L per single mark. The rest is in how marks combine on the sheet; the sheets show strokes merging into near-black masses with dark rims.

**Mark width and crossings** (measured before the aspect fix in "Dark ink" below; `tools/mark_probe.mjs`, `runs/mark-probe.txt`: one stroke at each of sizes 4, 8 and 16, pressure 0.6, ink #3b5b8c as given, no calibration; then two strokes of size 8 crossing; widths across the stroke over the size asked for):

| | width at half darkness ÷ size (4 / 8 / 16) | one mark, core L\* | where two cross, L\* |
|---|---|---|---|
| ink wash | 3.0 / 2.75 / 1.25 | 44.5 | 1.5 |
| ink wash, exact | 3.0 / 2.5 / 1.13 | 23.6 | 0 |
| watercolour, pinned edges | 1.0 / 1.5 / 1.31 | 65.8 | 65.4 |
| brush line | 1.25 / 1.25 / 1.25 | 68.6 | 75.3 |

- **Ink wash marks land wide.** The wrapper (`media/inkwash.js`) sets the pen splat's radius to the stroke's size, and a splat exp(−d²/r²) is 1.67 r wide at half height, before the dark ink saturates. The engine also caps the pen's radius (its size factor tops out at 3×), so sizes 8 and 16 land at about the same width (18–20 px).
- **Two ink wash marks crossing go to near black,** at or beyond what doubling one mark's absorbance predicts (about L\* 2 for the exact engine, 17 for the upstream one). In the pinned watercolour the second stroke does not darken the crossing; in brush line it lightens it.
- **Taking the size as the mark's width does not help** (switch *stroke size is: width* in *Ink wash, exact*, off by default; `runs/inkwash-width/`, calibrated with it on): marks of size 2 to 8 land 1.7–2.0× their size instead of 2.5–3.0×, but drawings read ΔE 32.9 (32.7–33.2) on Cézanne and 33.1 (32.6–33.8) on Gauguin, ΔL −23.4 and −21.1, against 33.0 and 32.4 without it, and the calibration fits worse (ΔE 3.92). Narrower pen splats lay darker cores (L\* 0–2 at sizes 2–8), so coverage falls while each mark darkens.
- **Still open** at this point: how many layers the hand lays over each place against what its glaze model expects. Answered in "Dark ink".

### Dark ink (2026-11-28)

**What the hand expected against what was laid.** The colour hand now logs, at each look at the sheet, the mean L\* of its own picture (what it expects to have laid) and of the real sheet (`hand_report.sync_log` in the receipt; `bench/colour-hand.mjs`, `setSheet`). One drawing each, Hokusai × Cézanne, seed 11 (`runs/ink-dark/`):

| look | hand expected → | ink wash, exact, laid | hand expected → | watercolour, pinned, laid |
|---|---|---|---|---|
| 200 strokes | 66.3 → 59.5 | 47.4 | 82.2 → 73.9 | 74.9 |
| 300 | 47.4 → 42.7 | 35.8 | 74.9 → 68.2 | 69.9 |
| 400 | 35.8 → 33.6 | 28.4 | 69.9 → 64.2 | 65.6 |

Each batch of 100 strokes darkened the ink wash sheet 2.5–3.4 times as much as the hand expected; watercolour's 0.75–0.9 times. The picture's mean is 49.7: the ink wash sheet passed it by the second look and kept going, since a glaze cannot be taken back.

**Ruled out, one drawing each unless noted:** the mark's width (half the hand's width: ΔE 33.0, overshoot still 2.7 times; *stroke size is: width*: 32.9 and 33.1 on Cézanne and Gauguin, three seeds each), lower bleed and faster drying (bleed 0.15, drying 0.9: 24.7, with the speed calibration below), and looking at the sheet more often (every 50 or 25 strokes: 23.1 and 23.2 against 23.8, with the speed calibration). Pressure: the mark responds to it (core L\* 56 at pressure 0.1, 17 at 1, at the hands' speed).

**Speed.** The pen has two modes: when it moves less than 0.4 of its radius in a frame it pools a little ink; otherwise it lays a splat every 0.6 radii, which saturates. The calibration's swatch strokes take 250 ms over 46 px (0.18 px/ms); the hands' strokes play at 1.2 px/ms. Core L\* of one size-7 mark at speeds 0.06 / 0.18 / 0.5 / 1.2 / 2.5 px/ms, on the drawing sheet: ink wash, exact 28 / 68 / 1 / 4 / 5; ink wash 47 / 77 / 9 / 21 / 22; watercolour, pinned edges 68 / 70 / 65 / 65 / 66. The calibration had been reading ink wash at a speed where its marks are far lighter than the hand's. A medium can now ask to be calibrated at a set speed (`calSpeed`, px/ms, in `bench/calibrate.js`; no other medium sets it). At 1.2 px/ms: strength 0.5, fit ΔE 2.54; the drawing ΔE 23.8, ΔL −12.3; overshoot about 1.9 times per look.

**The pen's speed depends on the sheet's shape** (an upstream bug, in both ink wash media). The pen measures its travel per frame with x in sheet widths and y in sheet heights, while its radius is in sheet heights, so on a wide sheet a horizontal stroke reads as slower than it is: it pools sooner and spaces its splats wider. The calibration sheet is 600 × 290 with 8 inks (aspect 2.1), 1,090 × 290 with 15; the drawing sheet 960 × 640 (1.5). On the drawing sheet at 1.2 px/ms, strength 0.5, size 5: core L\* 34 horizontal, 25 vertical; with the fix (`aspectFix` in the exact engine copy: the travel in sheet heights both ways) 23 and 22. So every calibration's horizontal swatches were read slower than the hand's strokes land. Adding pale tints to the calibration (`calTints`) widened its sheet and made this worse before the fix: strength 1 was chosen, and the drawing went back to ΔE 32.9.

**With the fix** (`aspectFix` and `calSpeed` 1.2 now the defaults of *Ink wash, exact*; `runs/ink-dark/confirm/`, the six jobs of `runs/inkwash-exact/`): the calibration chooses strength 0.25 (fit ΔE 1.67).

| painting | ink wash | ink wash, exact (storage only) | ink wash, exact (now) | ΔL now | hand's strokes now |
|---|---|---|---|---|---|
| Cézanne | 34.1 (33.4–34.6) | 33.0 (32.6–33.6) | **17.7** (17.6–17.9) | −3.8 | 861–873 |
| Gauguin | 33.6 (33.4–33.8) | 32.4 (32.1–32.7) | **18.7** (18.6–19.0) | −3.2 | 778–805 |

- 14 to 16 ΔE lower than either earlier ink wash, and ΔL from −20 to −26 to −3 to −4. For comparison, *Watercolour* in `runs/wet-baseline/` (Hokusai's hand, these paintings) read 18.0 and 19.8.
- The overshoot per look falls to 1.1–1.5 times (seed 11, `runs/ink-dark/fix-speed/`).
- **The aspect fix carries it:** with the fix and the ordinary 250 ms calibration (`runs/ink-dark/fix-only/`, one drawing) the calibration also chooses strength 0.25 and the drawing reads 18.1 (against 17.9 with both). The speed calibration is kept, since it measures marks at the speed they are drawn. Pale tints in the calibration, with the fix: 17.8 against 18.0 (one drawing each); left off (`calTints`), as it adds 40 s.
- Marks with the fix at strength 0.25 (`runs/mark-probe.txt`, last line): 2.0–2.25 times their size wide at half darkness (sizes 4 and 8), core L\* 36–43; two crossing, 30 → 11.
- Earlier figures that this changes: the mark table and the *stroke size is* test above were made with the bug; the half-float comparison stands (both storages were measured with the bug).
- *Ink wash* (`media/inkwash.js`) and its engine are unchanged and keep the bug.
- `runs/ink-dark/before_after.png`: the painting, *Ink wash, exact* with storage only, and now (Cézanne, seed 23).

**Two bench fixes found on the way.** `dev.learn` kept a field from the previous call when a job left it out, so in a run of jobs one job's mark width or look interval carried into the next (it voided two of the lever runs, `runs/ink-dark/levers/`, C and AC): it now resets mark width, pressure, restraint, look interval, palette, colour weight, calibration mode and the lay-in cell and strength to the page's defaults (the stroke budget, ink and lay-in mode the page sets itself, as before). And *the hand sees the sheet* only offered every 100 or 300 strokes: a job asking for 25 silently never looked. It now offers 25 and 50 as well.

### Speed: every medium at the calibration's speed and the hands' (2026-11-28)

The calibration draws its swatches at 0.18 px/ms unless a medium sets `calSpeed`; the learned hands' strokes play at 1.2 px/ms. `tools/speed_probe.mjs` draws one size-7 mark (pressure 0.6, ink #3b5b8c, 160 px) at 0.06, 0.18, 0.5, 1.2 and 2.5 px/ms on a fresh drawing-size sheet per medium, plus one vertical at 1.2, with each medium's control defaults, then settles and dries. Amount is the summed darkening across the mark (L\* × px), median over its middle 80 px (`runs/speed-check/probe.txt`):

| medium | amount at 1.2 ÷ at 0.18 | core L\* 0.18 → 1.2 | vertical ÷ horizontal at 1.2 |
|---|---|---|---|
| watercolour | 0.92 | 60.8 → 58.0 | 1.14 |
| watercolour, pinned edges | 0.90 | 69.7 → 67.8 | 1.13 |
| ink wash | 3.36 | 76.9 → 23.0 | 1.11 |
| ink wash, exact (strength 1, saturated) | 0.82 | 1.9 → 1.3 | 1.00 |
| oil | 0.55 | 32.9 → 52.8 | 1.10 |
| acrylic | 0.54 | 29.9 → 51.8 | 1.21 |
| palette knife | 0.78 | 31.2 → 34.5 | 1.13 |
| brush line | 1.01 | 78.0 → 80.1 | 0.87 |
| pencil | 1.09 | 58.7 → 58.3 | 0.96 |
| charcoal | 1.00 | 30.3 → 29.9 | 0.59 |
| pastel | 0.98 | 41.2 → 41.9 | 0.98 |
| pastel, stick | 1.21 | 40.0 → 39.6 | 0.97 |
| ballpoint | 1.02 | 71.2 → 71.3 | 0.96 |

- The dry media, brush line and both watercolours lay about the same mark at both speeds (0.90–1.21).
- Ink wash is the outlier (3.4 times; the pooling step, *Dark ink* above); *Ink wash, exact* already calibrates at 1.2.
- Oil and acrylic lay about half as much paint at the hands' speed (a faster stroke leaves less from the bristles: at 2.5 px/ms the core is L\* 82–85); knife 0.78.
- Charcoal's vertical mark carries 0.59 of the horizontal one's darkening (core L\* 48.5 against 29.9); the other dry media 0.96–0.98. Its paper is laid, with a direction to its grain; not changed here.

**Oil, acrylic and knife calibrated at the hands' speed** (`runs/speed-oil/`; Van Gogh's reed pen, Cézanne and Gauguin; `base/` as the bench is, seed 11; `cal12/` with `calSpeed` 1.2, seeds 11, 23, 37). The calibration chooses the same variant (oil and acrylic load 1, RGB model; knife its defaults); its lightness factor moves (oil 1.015 → 0.703, acrylic 1.051 → 0.867, knife 1.039 → 0.998) and its fit ΔE rises (oil 0.36 → 7.63, acrylic 0.61 → 1.42, knife 1.60 → 2.07).

| medium, painting | ΔE base | ΔE at the hands' speed (3 seeds) | ΔL base | ΔL at the hands' speed |
|---|---|---|---|---|
| oil, Cézanne | 18.71 | 18.37 (18.31–18.44) | +11.6 | +11.2 |
| oil, Gauguin | 23.02 | 22.72 (22.45–23.08) | +13.0 | +12.9 |
| acrylic, Cézanne | 16.66 | 16.59 (16.31–16.88) | +9.1 | +9.1 |
| acrylic, Gauguin | 20.93 | 20.85 (20.72–21.01) | +11.2 | +11.5 |
| knife, Cézanne | 17.46 | 17.51 (17.34–17.64) | +7.5 | +7.6 |
| knife, Gauguin | 20.75 | 20.55 (20.38–20.72) | +9.9 | +9.7 |

The drawings move by 0.34 ΔE or less, no more than the spread between seeds (up to 0.63). In every one of these the sheet matches what the colour hand expected to within ΔE 0.7–1.7 and ΔL ±0.03 (`medium_vs_hand`), so the lightness is in what the hand lays, not in the medium's response: at the last look the hand's own picture had mean L\* 61.6 (oil, Cézanne) against the painting's 49.7, still falling about 1 L\* per 100 strokes when the 1,200-stroke budget ended (`sync_log`). `calSpeed` is left unset for these three.

**A longer stroke budget** (`runs/speed-oil/budget/`, one drawing each, Cézanne, seed 11, the base calibration): 3,000 strokes instead of 1,200. Oil 18.71 → **16.46** (ΔL +11.6 → +7.8), acrylic 16.66 → **14.76** (+9.1 → +5.7); the sheet still matches the hand (ΔE 0.67 and 0.79). The hand's picture reads L\* 57.5 (oil) and 55.6 (acrylic) at the last look, against the painting's 49.7, falling about 0.1 L\* per 100 strokes over the last 500, so nearly level. So for the opaque media a longer budget closes about a third of the gap, and the remaining lightness is in what the hand lays, not in the medium. The budget is the page's *strokes, at most* control, which the page sets to 1,200 for media that run in time (`bench/app.js`; 6,000 for the dry ones); unchanged here (3,000 strokes took 276–288 s per drawing, against 134–144 s).

Two jobs in this session's batches (`runs/ink-width/sizeas`, `runs/speed-oil/budget`) hung once each and ran on the retry (`bench_run.mjs` reopens the page after 20 minutes).

### Ink character: the ink wash against ink drawings (2026-11-28)

The Hands project's ink books (`hands/books/`, public-domain sheets, CC0 manifests in `hands/corpus/<artist>/manifest.json`) serve as corpora for `tools/character.py`: Goya, Hugo, Hokusai, Kyōsai, Tiepolo. Distance is each sheet's character against the corpus, leave-one-out; genuine sheets against the rest of their own corpus read 0.70–0.87 at the median. Six drawings per setting (Hokusai's hand, Cézanne and Gauguin, three seeds; `runs/ink-character/`):

| corpus (sheets' own median) | ink wash | ink wash, exact (storage only) | ink wash, exact (now) | now, *stroke size is: width* | now, half the hand's mark width | watercolour, pinned edges |
|---|---|---|---|---|---|---|
| Goya (0.87) | 2.65 | 2.70 | 2.76 | 2.58 | 2.45 | 1.15 |
| Hugo (0.74) | 1.83 | 1.84 | 1.87 | 1.76 | 1.68 | 0.86 |
| Hokusai (0.85) | 2.59 | 2.58 | 2.67 | 2.56 | 2.46 | 1.81 |
| Kyōsai (0.70) | 2.47 | 2.50 | 2.55 | 2.43 | 2.35 | 1.48 |
| Tiepolo (0.75) | 3.82 | 3.83 | 3.84 | 3.65 | 3.55 | 2.10 |

- The storage and aspect fixes, which took the colour ΔE from 33 to 18, leave the character about where it was (0.02–0.11 further).
- The descriptors furthest out are the same in every ink wash setting: the coarsest band (band_8) z +3 to +5.5 and the finest bands (band_1, band_2) −2 to −6, so too much broad soft tone and too little fine line; and, against Kyōsai and Tiepolo, value spread +6.5 to +7.
- Narrower marks move every corpus closer, by 0.11–0.18 (*width*: drawing ΔE 17.9 and 18.7, as before) and 0.19–0.31 (half width: 18.0 and 19.0, 0.2–0.3 higher), and leave every distance at 2.3 to 4.7 times the corpus's own median. *Stroke size is* stays *radius* by default.
- *Watercolour, pinned edges* reads 0.86–2.10 against the same corpora (its descriptors furthest out, most often: chroma_fine −1.5 to −3.7 and value spread +2 to +5.6).

### Bug reports, drafted (2026-11-28)

`upstream-reports/` holds two reports, posted 2026-11-28 as [johnowhitaker/inkwash#2](https://github.com/johnowhitaker/inkwash/issues/2) and [msurguy/watercolor-playground#6](https://github.com/msurguy/watercolor-playground/issues/6) (the drafts as rechecked below): `inkwash-ISSUE.md` (johnowhitaker/inkwash: the pen's aspect bug with its one-line fix, the speed step, and half-float loss of ink and water) and `watercolor-playground-ISSUE.md` (msurguy/watercolor-playground: half-float pigment loss while a wash is wet). Each cites the figures measured here. Rechecked before any posting: the code lines reread at the commits named; the half-float rounding measured afresh (`tools/halffloat_probe.mjs`: on this M1 Max, in headless Chrome 158 and the app's own Chrome 156 pane, 10.006 reads back 10.0 and 1,000 passes of +0.001 leave 3.0 at 3.0); the pen's across/down difference rerun with upstream's storage (`tools/aspect_probe.mjs`, `runs/ink-dark/aspect-probe-*.txt`: core L\* 49–51 across, 37–43 down; with the fix 38–39 and 39–42); ink loss (`runs/ink-dark/ink-loss-recheck.txt`: −24.8% / −51.3% half, −0.2% / −8.5% 32-bit); watercolour pigment with only the storage switched (`runs/float-confirm-recheck.txt`: −31.4% half, +0.6% 32-bit; the bundled engine −28%) and water (`runs/water-recheck.txt`: 0.45 against 0.52 left at 8 s). The ink wash draft's paragraph on the pen's speed step was dropped (not a bug, and measured with the aspect bug in play). The half-float part is tested on this machine only; the aspect bug does not depend on the GPU.



## Five test strokes

These are the same in every medium (`TESTS` in `bench/core.js`):

1. a pressure ramp;
2. a fast S-curve;
3. six hatching strokes;
4. two blue strokes crossed by a yellow one, to show mixing;
5. a land, rest and lift, to show pooling or a gob.

The tab *Same strokes, every medium* runs all five on a fresh sheet of each medium and tabulates the receipts.

## Folders

- `index.html`, `bench/`: the page, the core (strokes, tests, receipts), papers, mixers, the registry, and `dev.js` (console helpers: `await import('/bench/dev.js'); await dev.run('pencil'); dev.loupe(x, y, w, h)`).
- `media/`: one file per medium (adapters for the three engines, and the media written here). `inkwash-engine.js` and `inkwash-engine-exact.js` are generated.
- `vendor/`: upstream files, unchanged, each with its LICENSE: `watercolour/engine.js` (bundled), `fluidpaint/`, `spectral/`, `measured/`, `inkwash/LICENSE`. One changed copy: `watercolour-pinned/engine.js` (its header lists the changes; `tools/pigment_probe.mjs` and `tools/water_probe.mjs` read its pigment and water).
- `upstream/`: shallow clones of every source read, kept for reference while building; not included in this repository (each source is linked in `NOTICES.md`).
- `learned/`: copy of the Hands engine, library and sample pictures (`tools/sync_hands.sh`).
- `corpus/`, `books/`, `hands-taught/`: corpora, books and hands made here (`tools/pastel_candidates.py`, `tools/teach_hand.mjs`; the Hands' own `build_corpus.py` and `build_book.py`, run against these folders).
- `upstream-reports/`: bug reports for upstream projects (posted 2026-11-28: inkwash#2, watercolor-playground#6).
- `runs/`: headless runs of the bench page (`tools/bench_run.mjs`): each folder has its jobs, calibrations, sheets and `runs.jsonl`. In this repository every record is kept but only a few of the sheets (images); the rest can be remade from the jobs files.
- `tools/`: `headless.mjs` and `bench_run.mjs` (the bench page in headless Chrome), `serve.py` (the no-cache server), `sync_hands.sh`, `watercolour-entry.ts` (rebundle: `tools/node_modules/.bin/esbuild tools/watercolour-entry.ts --bundle --format=esm --target=es2022 --outfile=vendor/watercolour/engine.js`) and `build_inkwash.py` (regenerates `media/inkwash-engine.js`; then `build_inkwash_exact.py` regenerates its 32-bit copy, read by `inkwash_probe.mjs`). `mark_probe.mjs`: a mark's width against its size, and two marks crossing, in any medium. `speed_probe.mjs`: one mark at five speeds and two directions, in any medium. `halffloat_probe.mjs`: whether the GPU rounds half-float writes to nearest or toward zero. `aspect_probe.mjs`: the ink wash pen across against down the sheet, per engine switch. The colour hand's receipt carries `sync_log` (what it expected against the sheet at each look). Edge measures: `edges.py` (a sheet's strongest edges), `edge_swatch.mjs` and `swatch_edges.py` (a fixed swatch, read across each stroke).

## Status, 2026-11-26

Every medium ran the five test strokes, alone and on the contact sheet. Each was checked by eye (at pixel scale where it mattered) and its receipts read. Brush line's measured mode was checked on the blue-under-yellow test: chrome yellow over cobalt mixes olive green where they cross.

- **Read as their medium:** watercolour, ink wash, oil, acrylic, charcoal, pencil, ballpoint, relief (clay and gold checked).
- **Works but plain:** brush line (bristle texture fine, pressure-to-width weak on long strokes), pastel (honeycomb tooth reads regular).
- **Falls short:** palette knife (a loaded brush, not a blade).


## Palette knife release — 10 December 2026

The former oil-brush adapter has been replaced by a blade model with finite pigment, wet pickup, scrape mode and physical relief. The pilot selected marks through that renderer from four actual palette-knife paintings; the later expanded-corpus trial did not outperform the retained ten-mark pilot vocabulary on these development comparisons. The later gesture and fine-detail passes are designed algorithms, not newly trained neural models or recovered artist gestures.

Training provenance is in `corpus/palette-knife/manifest.json` and `corpus/palette-knife-v2/manifest.json`. Earlier measurements, trial comparisons and receipts are retained in `verification/palette-knife-training/` and `verification/palette-knife-v2/`. The two portraits subsequently became repeated development examples; initial “held-out” labels describe the original corpus split, not a fresh holdout claim for the final result.

The following development entries preserve the December 9 record. The current public preset is `?knife-colour-detail=1#knife`, with 3,000 base strokes, the original 1,200 fine strokes, and 600 added colour-detail corrections. The original 4,200 seed-11 strokes replay with identical paths and paint parameters; all four final paintings replay pixel-for-pixel. Final improvements include additional strokes and rendering time.

## Palette knife: fine contacts, 2026-12-09

`?knife-precision=1#knife` selects **Palette knife, fine edges and tips**.
It uses the trained pilot vocabulary with the finer planner for 3,000 base
strokes, then up to 1,200 designed fine strokes (4,200 total). The finisher in
`bench/knife-detail.mjs` tries 1–6.4 px edge and pointed-tip contacts, tapered
pressure and short curved paths. It selects locations from reference residuals
and gradients across the whole picture, without eye/mouth annotations. Local
continuous colours compensate for measured underpaint mixing. Each candidate
is trialled through the physical height/pigment renderer; a full-sheet
acceptance check restores the paint state if the local objective fails to
improve. Per-stroke contact parameters are saved and honoured during replay.

This is a coded renderer/planning improvement, not another training run. The
existing trained marks and museum-source provenance are retained. Broad face
contact remains the default for manual strokes and previous presets.

`verification/palette-knife-v3/review.html` compares the same Getty and NGA
portraits with the previous 3,000-stroke version and an equal 4,200-stroke
control. Both new and control runs use the strongest prior vocabulary, palette
24, feedback every 25 strokes, no lay-in, no calibration, and restraint zero.
The controls separate this change from merely increasing the stroke count.
These portraits are development examples, not independent generalization data.

Checks: `node tools/test_knife_precision.mjs`; existing blade regressions:
`node tools/test_knife.mjs verification/palette-knife-v3/renderer-regression`.
Reproduce renders with `tools/bench_run.mjs` and the v3 jobs JSON files, then
`python3 tools/measure_knife_precision.py` and `python3 tools/knife_precision_report.py`.


## Palette knife: rounded broad marks, 2026-12-09

`?knife-rounded=1#knife` selects the existing fine-detail hand with the new
**rounded face** blade contact. Broad marks use an elliptical contact, a curved
lift-off deposit, wider shoulder ridges and gradual distance-based turning.
This changes the contact geometry and blade motion; it does not blur the image
or smooth away the physical paint height. The earlier face, edge and tip
contacts remain unchanged. `?knife-precision=1#knife` still selects the v3 look.

The trained vocabulary and finishing pass remain the same: 3,000 base strokes
and up to 1,200 fine strokes, with the same 24-colour base palette and feedback
every 25 strokes. This is a renderer change, not a new training run.

`verification/palette-knife-v4/review.html` compares both Getty and NGA portraits
with the saved v3 results at equal budgets and seeds 11 and 29. The review
includes whole paintings, enlarged broad marks, faces, colour/structure
measurements, and physical paint-height statistics reconstructed from saved
strokes. These remain development portraits, not independent generalization
tests. Some angular edges remain where knife strokes overlap.

Validation: `node tools/test_knife_rounded.mjs`, plus the existing
`tools/test_knife.mjs` suite. Renders use v4 `jobs.json` and `repeat-jobs.json`
with `tools/bench_run.mjs`. Measurement/report tools are
`tools/measure_knife_rounded.py`, `tools/knife_rounded_relief.mjs`, and
`tools/knife_rounded_report.py`.


## Palette knife: wet overlaps, 2026-12-09

`?knife-overlap=1#knife` enables **wet blend** with the rounded knife. Large
contacts progressively exchange more underpaint colour, skim raised seams,
and leave a thin joining film instead of another complete slab. Uneven
one-sided ridges retain knife relief. All lifted paint stays on the finite
blade, and all deposits come from that load. The transition spans blade
widths 6–12 px; fine tip/edge contacts and smaller marks keep their behaviour.

This changes paint transfer, not the trained hand or stroke budget. The
preset keeps 3,000 base strokes plus 1,200 fine strokes, palette 24, feedback
every 25 strokes, no lay-in and no calibration. The previous rounded preset
is available at `?knife-rounded=1#knife` with layered overlap.

`verification/palette-knife-v5/review.html` compares both portraits with the
matching v4 results, seeds 11 and 29, including background and face crops,
colour/structure measurements, and paint-height statistics. These are
development comparisons. Some distinct broad shapes remain visible.

Checks: `tools/test_knife_overlap.mjs`, `tools/test_knife.mjs`, and
`tools/test_knife_overlap_ui.mjs`. Reproduction: `tools/bench_run.mjs` with
the v5 jobs and repeat-jobs files, `tools/measure_knife_overlap.py`,
`tools/knife_overlap_relief.mjs` and `tools/knife_overlap_report.py`.


## Palette knife: varied broad gestures, 2026-12-09

`?knife-varied=1#knife` selects **Palette knife, varied wet gestures**, using
the existing learned vocabulary and wet-overlap renderer. The helper in
`bench/knife-gestures.mjs` varies larger marks among presses, pulls, skims
and sweeps. Each family coordinates width, pressure, path length/curvature,
blade angle, load and pickup. Ridge side and phase also vary deterministically.

Variation fades in across 8–16 px nominal blade width. Smaller marks are
unchanged, and generic local reference contrast attenuates or blocks changes
near strong edges. No face, eye or mouth annotations are used. The fine-detail
pass remains unchanged. Saved strokes include actual varied geometry and
parameters for faithful replay. Each proposed variation is also trialled against
the original stroke in the actual renderer. It is retained only when weighted
local colour/edge error does not increase. Rejected trials restore paint height
and pigment. This is designed variation, not new training.

`verification/palette-knife-v6/review.html` compares both portraits against
v5 at the same 4,200-stroke budget and seeds 11/29. It includes background
and face crops, eye/mouth metrics, actual gesture counts, and paint-height
checks. These remain development comparisons on the same artist and sitter.
The old preset remains available at `?knife-overlap=1#knife`.

Checks: `tools/test_knife_gestures.mjs`, `tools/test_knife.mjs`, and
`tools/test_knife_varied_ui.mjs`. Reproduce with v6 jobs through
`tools/bench_run.mjs`, followed by `tools/measure_knife_varied.py`,
`tools/knife_varied_relief.mjs` and `tools/knife_varied_report.py`.

## Palette knife: colour-aware fine work, 2026-12-09

`?knife-colour-detail=1#knife` selects **Palette knife, varied gestures and
colour detail**. It retains the v6 learned vocabulary and broad-gesture
system. An additional 600-stroke correction pass in `bench/knife-detail.mjs` adds
opponent-colour error and colour boundaries to its generic priorities,
tries uncompensated reference colour as well as mixing compensation, and
puts more weight on matching colour gradients. No face or mouth coordinates
are used. Each accepted stroke must improve the actual-render objective.
The original finishing algorithm remains the default for earlier hands.

This is an algorithm change, not new training. The same two development
portraits are compared at seeds 11 and 29. The new version keeps the existing
4,200 marks and adds 600 fine corrections, for 4,800 total. This is not an
equal-stroke-budget comparison; extra detail work contributes to the gain. The review at
`verification/palette-knife-v7/review.html` includes mouth and eye crops,
colour/structure measurements and background comparisons. All 4,200 existing seed-11
strokes are compared exactly against v6; all four broad-gesture receipts
are compared, and complete paintings are replayed from their saved strokes.

Reproduce with `tools/bench_run.mjs verification/palette-knife-v7/all-jobs.json
verification/palette-knife-v7/evaluation`, then
`tools/measure_knife_colour_detail.py` and `tools/knife_colour_detail_report.py`.
Checks: `tools/test_knife_colour_detail.mjs`,
`tools/check_knife_colour_detail_preservation.mjs`, and
`tools/test_knife_colour_detail_ui.mjs`.

Across the two seeds, mouth colour error improves by 9.4% (Getty) and 11.1%
(NGA) versus v6, with higher mouth and eye structural similarity. The extra
600 strokes cost about 35 seconds per portrait in these runs.

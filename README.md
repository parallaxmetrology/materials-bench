# Materials bench

Eleven drawing and painting media behind one stroke format. Every medium takes the same stroke (points with position, pressure and time, a colour and a size) and returns a receipt of what it did with it: what changed, where, by how much, and how long it took to settle. Hands learned from drawings (public-domain sheets from museum collections, and one from the author's own drawings) can draw a picture through any of them, and the result is measured against the picture.

- **Open the bench:** https://parallaxmetrology.github.io/materials-bench/
- **How it works, with live figures:** https://parallaxmetrology.github.io/materials-bench/about.html
- **Lab notes** (every measurement, in the order it was made): [NOTES.md](NOTES.md)

<table>
<tr>
<td width="25%"><img src="docs/figures/draw-hokusai.jpg" alt="brush line drawing"><br><sub><b>Brush line</b> · Hokusai's hand, <i>Lady Holding a Cat</i></sub></td>
<td width="25%"><img src="docs/figures/draw-towel.jpg" alt="soft pastel drawing"><br><sub><b>Soft pastel</b> · Degas's hand, <i>Woman with a Towel</i></sub></td>
<td width="25%"><img src="docs/figures/draw-hurricane.jpg" alt="watercolour drawing"><br><sub><b>Watercolour, pinned edges</b> · a Homer hand taught here, <i>Hurricane, Bahamas</i></sub></td>
<td width="25%"><img src="docs/figures/draw-ingres.jpg" alt="pencil drawing"><br><sub><b>Pencil</b> · Ingres's hand, his 1822 self-portrait</sub></td>
</tr>
<tr>
<td><img src="docs/figures/strokes-watercolour-pinned.jpg" alt="test strokes in watercolour"><br><sub>the five test strokes: <b>watercolour</b></sub></td>
<td><img src="docs/figures/strokes-oil.jpg" alt="test strokes in oil"><br><sub><b>oil</b></sub></td>
<td><img src="docs/figures/strokes-pastel.jpg" alt="test strokes in soft pastel"><br><sub><b>soft pastel</b></sub></td>
<td><img src="docs/figures/strokes-charcoal.jpg" alt="test strokes in charcoal"><br><sub><b>charcoal</b></sub></td>
</tr>
</table>

Top: learned hands drawing public-domain pictures through four of the media. Bottom: the same five test strokes (a pressure ramp, a fast S-curve, hatching, blue under yellow, a land-rest-lift) in four media. More of both on the [about page](https://parallaxmetrology.github.io/materials-bench/about.html).

The wet media need WebGL 2 with float render targets (desktop Chrome, Edge or Safari). The page also lays out for phones and tablets; the wet media there depend on the device's GPU.

## Palette knife update — December 2026

[Try the palette knife](https://parallaxmetrology.github.io/materials-bench/?knife-colour-detail=1#knife) · [Portrait comparisons and measurements](https://parallaxmetrology.github.io/materials-bench/verification/palette-knife-v7/review.html)

The knife now uses its own blade model: finite paint, wet pickup, scraping and a lit paint-height surface. A vocabulary selected through the renderer from actual Courbet and Cézanne palette-knife paintings supplies the starting marks. Designed presses, pulls, skims and sweeps vary the broader strokes; fine edge and tip passes recover smaller colour boundaries.

The latest comparison keeps all 4,200 previous strokes and adds 600 fine corrections, for **4,800 strokes**. Across the same two development portraits at seeds 11 and 29, mouth colour error falls **9.4% and 11.1%**, with improved mouth and eye structural similarity. The extra pass costs about 35 seconds per painting in these runs. This is not an equal-budget comparison or a new training run; the two portraits share an artist and sitter.

![Previous varied knife and the final colour-detail pass](verification/palette-knife-v7/comparison.png)

The [protocol](verification/palette-knife-v7/protocol.json), [measurements](verification/palette-knife-v7/evaluation/metrics.json), [saved-stroke checks](verification/palette-knife-v7/preservation-checks.json), and [training provenance](corpus/palette-knife/manifest.json) accompany the images. Earlier comparisons remain in `verification/`.

## The media

| Medium | What it is | From |
|---|---|---|
| Watercolour | water and pigment on paper: bleeding, tide lines, granulation, glazing | [Watercolor Playground](https://github.com/msurguy/watercolor-playground) (Maksim Surguy, MIT), unchanged |
| Watercolour, pinned edges | the same engine, copied and changed: a wash on dry paper keeps a hard edge; pigment and water in 32-bit floats | the same, changed here |
| Ink wash | pen and ink with a water brush that moves it | [inkwash](https://github.com/johnowhitaker/inkwash) (Jonathan Whitaker, MIT), unchanged |
| Ink wash, exact | the same engine, copied: ink and water in 32-bit floats, and the pen's speed read the same way in every direction | the same, changed here |
| Oil, acrylic | bristles dragging wet paint into paint, lit as a surface | [Fluid Paint](https://github.com/dli/paint) (David Li, MIT) |
| Palette knife | rigid blade contact, finite pigment, wet pickup, scraping and paint-height relief | written here |
| Brush line | pressure-weighted dabs with round, flat and bristle tips; spectral or measured colour mixing | dab model after libmypaint and p5.brush; [spectral.js](https://github.com/rvanwijnen/spectral.js) (MIT); measured tubes via [claude-paint](https://github.com/aliceisjustplaying/claude-paint) (MIT code, CC0 spectra) |
| Pencil, charcoal, soft pastel, pastel stick | dry media on toothed papers: the grain gates the mark | written here |
| Ballpoint | uneven flow, skips, a gob where it lands | written here, after the behaviour described in Ploma |
| Relief | strokes raise a height map lit as clay, glaze, gold, chrome | written here |

## Run it locally

```bash
python3 tools/serve.py
```

then open http://localhost:7861. The server turns caching off, so edited modules are always fetched fresh. No build step and no dependencies.

The measuring tools drive the same page in headless Chrome (Node 22 or later for its built-in WebSocket, and Google Chrome; on macOS it is found in /Applications, elsewhere set `CHROME` to its path; no npm packages): for example `node tools/speed_probe.mjs pencil,oil`, `node tools/halffloat_probe.mjs`, or `node tools/bench_run.mjs <jobs.json> <out dir>` for learned-hand drawings with receipts. Each tool's header says what it measures.

## What is here

- `index.html`, `bench/`: the page, strokes and receipts, papers, mixers, calibration, the colour hand.
- `media/`: one file per medium.
- `vendor/`: third-party engines, each with its licence; `vendor/watercolour-pinned/` is the changed copy.
- `learned/`: a copy of the Hands engine, its 24 hand files and sample pictures. `hands-taught/`: hands taught here (Degas pastel, Homer watercolour), from `corpus/` and `books/` (public-domain sheets with their museum sources).
- `tools/`: the server, the headless runner, probes, and the build scripts for the ink wash engine copies.
- `runs/`: the records of every headless run (receipts, logs, tables) and a few of the drawings.
- `upstream-reports/`: two bug reports sent upstream, [johnowhitaker/inkwash#2](https://github.com/johnowhitaker/inkwash/issues/2) and [msurguy/watercolor-playground#6](https://github.com/msurguy/watercolor-playground/issues/6).

## Licence

Code written here: MIT ([LICENSE](LICENSE)). Documentation, figures, records and hand files: CC BY 4.0 ([LICENSE-CONTENT](LICENSE-CONTENT)). Third-party code keeps its own licence ([NOTICES.md](NOTICES.md)). The pictures are public-domain works.

## Made by

Russell Parrish. More info: Parallax Metrology at [www.parallaxmetrology.com](https://www.parallaxmetrology.com)

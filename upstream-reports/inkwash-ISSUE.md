<!-- DRAFT for johnowhitaker/inkwash. POSTED 2026-11-28 as https://github.com/johnowhitaker/inkwash/issues/2. Rechecked 2026-11-28: code read at 1b14f89; figures rerun (materials-bench runs/ink-dark/aspect-probe-*.txt, ink-loss-recheck.txt; tools/halffloat_probe.mjs). -->

**Title:** Pen speed reads differently across and down the sheet; half-float ink drains while wet on some GPUs

Thank you for inkwash. I have been driving its engine by script in a small test harness (the engine code from `index.html` at 1b14f89, unchanged, with strokes played at set speeds and pressures and the result measured from the screen and from the engine's textures), and found two things that change how much ink a stroke lays.

### 1. The pen measures its travel with x in sheet widths and y in sheet heights

In `updateBrush`:

```js
const dx = ptr.bx - px, dy = ptr.by - py;
const dist = Math.hypot(dx, dy);
```

`bx`/`by` are 0..1 texture coordinates, so `dx` is a fraction of the sheet's width and `dy` of its height, while the pen radius (`penRadius`) and the splat spacing (`radius * 0.6`) are fractions of the height (the splat shader corrects for this with `p.x *= uAspect`; the distance here does not). On a landscape window a horizontal stroke therefore reads as slower than the same stroke drawn down the sheet (on a portrait screen, faster). That changes `ptr.speed` (and with it the pen's radius, density and simulated pressure), whether the stroke crosses the `dist < radius * 0.4` threshold and pools, and how many splats it lays. The water brush's `dist < radius * 0.25` check uses the same `dist`.

Measured on a 960 × 640 canvas, three strokes each way at 1.2 px/ms, the same ink, size and pressure, the engine as is: core L\* 49–51 drawn across, 37–43 drawn down. With the distance taken in height units, 38–39 across and 39–42 down; only the horizontal strokes change:

```js
const dist = Math.hypot(dx * canvas.width / canvas.height, dy);
```

(The splat positions themselves are fine; only the distance used for speed, pooling and step count is affected.)

### 2. Ink and water are stored as half floats, and this GPU truncates on write

`ink`, `fixed` and `wet` are `RGBA16F` / `R16F`. On this machine, values written to a half-float render target round toward zero rather than to nearest: 10.006 reads back as 10.0 (nearest would be 10.0078), 1.0019 as 1.00098 (nearest 1.00195), and 1,000 passes each adding 0.001 to 3.0 leave it at 3.0. (Read back through a copy into an `RGBA32F` target, so the readback does no conversion.) Every pass that changes a texel then loses about half a step on average, so ink drains while the paper is wet and the advection pass keeps rewriting it:

| ink summed over the sheet, last stroke to fixed | half float (as is) | `RGBA32F` / `R32F` |
|---|---|---|
| six pen lines | −24.8% | −0.2% |
| six pen lines, then a water-brush wash over them | −51.3% | −8.5% |

Under the wash the difference is visible: the block's mean L\* was 26 with half floats and 3 with 32-bit. Water: 0.33 left at 10 s against the 0.39 the decay sets, 0.39 with 32-bit storage. Dry paper is unaffected, since the advection returns the stored value unchanged there. The loss that remains under a wash with 32-bit storage is not a storage effect; I have not traced it.

Storing those three targets as `RGBA32F` / `R32F` when `EXT_color_buffer_float` and `OES_texture_float_linear` are both available removes the loss here.

Measured on one machine: Apple M1 Max, Chrome 156 and headless Chrome 158, ANGLE on Metal. I have not tried other GPUs or browsers, so the half-float part may not show on hardware that rounds to nearest; the first issue does not depend on the GPU.

Happy to share the probe scripts or open a PR for either change if useful.

Rus Parrish, Parallax Metrology (github.com/parallaxmetrology)

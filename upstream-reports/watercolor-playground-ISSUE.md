<!-- DRAFT for msurguy/watercolor-playground. POSTED 2026-11-28 as https://github.com/msurguy/watercolor-playground/issues/6. Rechecked 2026-11-28: Engine.ts lines read at 27ee4e6; figures rerun (materials-bench runs/float-confirm-recheck.txt, runs/water-recheck.txt; tools/halffloat_probe.mjs). -->

**Title:** Half-float pigment drains while a wash is wet on GPUs that truncate (seen on Apple M1 Max, Chrome)

Thank you for Watercolor Playground. I have been driving its engine (`src/engine/Engine.ts` at 27ee4e6, bundled unchanged) by script in a small test harness, reading its pigment texture directly, and found that a wet wash loses more than a quarter of its pigment before it dries on this machine.

**What happens.** `ink`, `fixed` and `wet` are allocated as half floats (`Engine.ts` lines 321–323: `HALF_FLOAT_RGBA`, `HALF_FLOAT_R`). On this machine, values written to a half-float render target round toward zero rather than to nearest: 10.006 reads back as 10.0 (nearest would be 10.0078), 1.0019 as 1.00098 (nearest 1.00195), and 1,000 passes each adding 0.001 to 3.0 leave it at 3.0. (Read back through a copy into an `RGBA32F` target, so the readback does no conversion.) Every pass that changes a texel's pigment therefore loses about half a step on average. While the paper is wet the advection and diffusion passes rewrite every wet texel each frame, so the loss accumulates until the wash dries.

**Measured** (one swatch of horizontal strokes at the engine's defaults, the pigment textures summed from the last stroke to dry):

- the bundled engine as is: −28% of its pigment (−21% to −31% over our earlier runs);
- a copy of the engine with only the storage switchable (our other changes to it turned off): −31.4% with half floats, +0.6% with `ink` and `fixed` as `RGBA32F`. The 32-bit sheet holds about 50% more pigment and its swatch reads L\* 77.7 against 85.7;
- water, at drying 0.4: 0.45 left after 8 s with half floats, against 0.52 with `R32F` (about 13% less); negligible at drying 1.

**Suggested change.** Allocate `ink`, `fixed` and `wet` as 32-bit (`RGBA32F`, `R32F`) when `EXT_color_buffer_float` and `OES_texture_float_linear` are both available, keeping half floats as the fallback. The undo history can stay half float; in our copy the other change needed was converting saved half-float data to 32-bit when it is written back.

In our measurements the loss is largest where pigment moves most, the fringe of a wet wash, so it also changes how edges form, not only how dark a wash dries.

Measured on one machine: Apple M1 Max, Chrome 156 and headless Chrome 158, ANGLE on Metal. I have not tried other GPUs or browsers; on hardware that rounds to nearest this may not show.

Happy to share the probe scripts or open a PR if useful.

Rus Parrish, Parallax Metrology (github.com/parallaxmetrology)

# Palette knife release — 10 December 2026

The blade renderer and its complete dependencies are released with the final varied-gesture and colour-detail preset. Public navigation and the microsite are updated; measured renderer code and the retained knife hand match the tested development version.

## Validation

- `node tools/test_knife_colour_detail.mjs`: 15 checks passed, including unchanged legacy finishing, deterministic selection, actual-render gains, cancellation, and exact saved-stroke replay.
- `node tools/test_knife_gestures.mjs`: 21 checks passed, including small-mark protection, four gesture families, rejected-trial restoration, and exact replay.
- `node tools/test_release.mjs --nested <output-directory>`: the preset loads under `/materials-bench/`, a 100-stroke app painting includes the correction pass and replays identically, pencil still lays all five test strokes, the microsite's live knife figure runs, all comparison links return 200, and the 390px layout has no horizontal overflow.
- All local HTML links in the microsite and archived comparisons resolve. All published hand vocabularies have unique mark IDs.

The complete portrait comparisons were run on both pictures at seeds 11 and 29, with saved replay proofs in `verification/palette-knife-v7/`. The 4,800-stroke result includes 600 extra fine corrections; it is not an equal-budget comparison with v6.

The original corpus split labels are retained as provenance. After repeated development on the two portraits, those pictures are no longer independent holdouts for the final result. No additional neural training is claimed.

Local installation scripts, machine-specific deployment records, cached museum HTML and abandoned diagnostics are omitted from the public package. Earlier comparison images, measurements, source provenance and the regression fixtures used by tests are retained.

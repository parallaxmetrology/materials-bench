// Entry for bundling Watercolor Playground's engine (unchanged upstream source) as one ES module.
export * from '../upstream/watercolor-playground/src/engine/Engine';
export { BRUSH_PRESETS, buildBrush } from '../upstream/watercolor-playground/src/engine/brushes';
export { PAPERS } from '../upstream/watercolor-playground/src/engine/papers';
export { pigmentFromHex } from '../upstream/watercolor-playground/src/engine/spectral';

// The media the hand can draw with. A medium is a pigment (how dark it goes, what colour it is, how it
// catches the paper's tooth), a kind of mark (a stick, a brush, a point, a pen that dots), the habit the
// hand arrives with, and what a place in a thing can suggest it learn. Optionally, a white it can lay on
// top to cut lights back into the dark.
//
// The engine and the page both read the one live medium, M, so what is seen is what was judged.

export const PAPER = 0.95; // white paper; lights are paper the hand left alone
const WHITE = 0.995;

// shared helpers for proposals
const along = (p) => ({ mode: "along", ...p });
// a patch of parallel lines at a set angle: how a hand lays tone with a point
const hatch = (angle, len, w, lines, spacing, press, extra = {}) => ({ mode: "fixed", angle, len, w, lines, spacing, bend: 0, taper: 0.35, soft: 0.25, press, jit: 0.02, ...extra });

export const MEDIA = {
  charcoal: {
    key: "charcoal",
    label: "Charcoal",
    blurb: "vine charcoal on tooth paper: sweeps, and the side of the stick for mass",
    dark: 0.07,
    rgb: [27, 23, 21],
    lift: 0.6,
    kind: "stick",
    flatAt: 9,
    mu: 4,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (m.flat ? 0.8 : 0.35 + 0.35 * m.soft) * (1 - g),
    habit: [
      { len: 120, w: 7, bend: 0.62, curl: 0.016, taper: 0.85, soft: 0.55, press: 0.5, jit: 0.05 },
      { len: 48, w: 3.2, bend: 0.62, curl: 0.03, taper: 0.85, soft: 0.45, press: 0.55, jit: 0.07 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      return {
        edge: [
          along({ len: j(straight > 0.4 ? 150 : 70), w: j(clamp(w, 1.1, 6)), bend: 0.1, taper: 0.35, soft: 0.25, press: 0.8, jit: 0.012 }),
          along({ len: j(90), w: j(clamp(w, 1.1, 6)), bend: 0.92, taper: 0.55, soft: 0.4, press: 0.7, jit: 0.02 }),
          along({ len: j(110), w: j(1.25, 0.1), bend: 0.55, taper: 0.4, soft: 0.2, press: 0.85, jit: 0.015 }),
          along({ len: j(clamp(w, 1.5, 7) * 3 + 8), w: j(clamp(w * 1.2, 1.5, 7)), bend: 0.3, taper: 0.3, soft: 0.45, press: 0.7, jit: 0.25 }),
          along({ len: j(60), w: j(clamp(w * 2, 3, 12)), bend: 0.8, taper: 0.5, soft: 0.95, press: 0.4, jit: 0.03 }),
          { ...base, w: j(Math.max(1.1, base.w * 0.45)), curl: 0, bend: 0.35, len: j(base.len * 0.8) },
        ],
        mass: [
          along({ len: j(Math.max(70, w * 9)), w: j(clamp(3 * w + 10, 10, 36)), bend: 0.12, taper: 0.45, soft: 0.55, press: 0.34, jit: 0.03 }),
          along({ len: j(Math.max(60, w * 7)), w: j(clamp(3 * w + 8, 10, 30)), bend: 0.5, taper: 0.45, soft: 0.7, press: 0.34, jit: 0.04 }),
          hatch(theta + Math.PI / 4 + (R() - 0.5) * 0.4, j(34), j(clamp(w * 0.6, 1.4, 3.5)), 6, j(4), 0.6, { soft: 0.4 }),
          { mode: "across", len: j(clamp(w * 0.7, 1.2, 6) * 4 + 16), w: j(clamp(w * 0.7, 1.2, 6)), bend: 0.35, taper: 0.5, soft: 0.4, press: 0.6, jit: 0.05 },
          along({ len: j(clamp(w, 2, 8) * 3.2 + 6), w: j(clamp(w, 2, 8)), bend: 0.3, taper: 0.3, soft: 0.6, press: 0.55, jit: 0.3 }),
          { ...base, w: j(base.w * 1.8), curl: 0, len: j(base.len * 0.8), soft: Math.min(0.85, base.soft + 0.2), press: base.press * 0.8 },
        ],
      };
    },
  },

  ink: {
    key: "ink",
    label: "Brush & ink",
    blurb: "sumi ink from a round brush: hard edges, and bristles that run dry",
    dark: 0.04,
    rgb: [18, 17, 24],
    lift: 0.5,
    kind: "brush",
    flatAt: Infinity,
    mu: 1.2,
    whiteName: "white gouache",
    tooth: (m, g) => 1 - (0.08 + 0.7 * m.dry) * (1 - g),
    habit: [
      { len: 130, w: 3.2, bend: 0.62, curl: 0.016, taper: 0.8, soft: 0.1, press: 0.95, jit: 0.04, dry: 0.35 },
      { len: 52, w: 1.2, bend: 0.62, curl: 0.03, taper: 0.6, soft: 0.1, press: 1, jit: 0.05, dry: 0 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      return {
        edge: [
          along({ len: j(straight > 0.4 ? 150 : 80), w: j(clamp(w, 1.2, 5)), bend: 0.12, taper: 0.5, soft: 0.05, press: 1, jit: 0.01, dry: 0 }),
          along({ len: j(100), w: j(clamp(w * 1.4, 2, 9)), bend: 0.9, taper: 0.85, soft: 0.08, press: 0.95, jit: 0.02, dry: 0.1 }),
          along({ len: j(120), w: j(1.1, 0.1), bend: 0.6, taper: 0.3, soft: 0.05, press: 1, jit: 0.01, dry: 0 }),
          along({ len: j(70), w: j(clamp(w * 1.6, 3, 10)), bend: 0.5, taper: 0.6, soft: 0.1, press: 0.9, jit: 0.04, dry: 0.75 }),
          { ...base, w: j(Math.max(1.1, base.w * 0.45)), curl: 0, bend: 0.35, len: j(base.len * 0.8), dry: 0 },
        ],
        mass: [
          along({ len: j(Math.max(70, w * 8)), w: j(clamp(2 * w + 8, 10, 18)), bend: 0.15, taper: 0.3, soft: 0.1, press: 0.9, jit: 0.03, dry: 0.85 }),
          along({ len: j(Math.max(50, w * 6)), w: j(clamp(1.5 * w + 6, 6, 14)), bend: 0.55, taper: 0.5, soft: 0.12, press: 0.95, jit: 0.04, dry: 0.5 }),
          hatch(theta + Math.PI / 4 + (R() - 0.5) * 0.3, j(26), j(1.1, 0.1), 6, j(3.2), 1, { soft: 0.05 }),
          hatch(0.8 + (R() - 0.5) * 0.2, j(22), j(1.0, 0.1), 7, j(2.2), 1, { soft: 0.05 }),
          { ...base, w: j(clamp(base.w * 2.2, 4, 14)), curl: 0, len: j(base.len * 0.7), dry: 0.7 },
        ],
      };
    },
  },

  pencil: {
    key: "pencil",
    label: "Graphite",
    blurb: "a soft pencil: lines, contours and hatching, never the side of the lead; it never reaches black",
    dark: 0.3,
    rgb: [52, 54, 60],
    lift: 0.75,
    kind: "point",
    flatAt: Infinity, // a point: no side-of-the-lead fog, tone has to come from lines
    mu: 1.5,
    whiteName: "white pencil",
    tooth: (m, g) => 1 - (m.flat ? 0.85 : 0.55 + 0.2 * m.soft) * (1 - g),
    habit: [
      { len: 120, w: 2.4, bend: 0.62, curl: 0.016, taper: 0.7, soft: 0.35, press: 0.55, jit: 0.04 },
      { len: 44, w: 1.3, bend: 0.62, curl: 0.03, taper: 0.7, soft: 0.3, press: 0.6, jit: 0.06 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      return {
        edge: [
          along({ len: j(straight > 0.4 ? 160 : 80), w: j(clamp(w * 0.6, 1, 2.6)), bend: 0.1, taper: 0.3, soft: 0.2, press: 0.85, jit: 0.01 }),
          along({ len: j(90), w: j(clamp(w * 0.7, 1, 3)), bend: 0.9, taper: 0.5, soft: 0.3, press: 0.75, jit: 0.02 }),
          along({ len: j(130), w: j(1.0, 0.05), bend: 0.55, taper: 0.4, soft: 0.15, press: 0.9, jit: 0.012 }),
          along({ len: j(clamp(w, 1.2, 4) * 4 + 10), w: j(clamp(w * 0.8, 1.2, 4)), bend: 0.3, taper: 0.3, soft: 0.35, press: 0.7, jit: 0.22 }),
          { ...base, w: j(Math.max(1, base.w * 0.5)), curl: 0, bend: 0.35, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch(theta + Math.PI / 4 + (R() - 0.5) * 0.3, j(40), j(clamp(w * 0.5, 1, 2)), 7, j(2.8), 0.6),
          hatch(theta - Math.PI / 4 + (R() - 0.5) * 0.3, j(40), j(clamp(w * 0.5, 1, 2)), 7, j(2.8), 0.6),
          hatch(0.8 + (R() - 0.5) * 0.2, j(34), j(1.3, 0.1), 9, j(2.0), 0.75), // the right-hander's hatch, whatever the thing
          { mode: "across", len: j(clamp(w * 0.5, 1, 3) * 6 + 16), w: j(clamp(w * 0.5, 1, 3)), bend: 0.4, taper: 0.4, soft: 0.3, press: 0.6, jit: 0.04 },
          hatch(theta + (R() - 0.5) * 0.3, j(40), j(1.1, 0.1), 5, j(3.4), 0.5, { mode: "along", bend: 0.5 }), // lines that follow the form
        ],
      };
    },
  },

  stipple: {
    key: "stipple",
    label: "Pen stipple",
    blurb: "a technical pen that only dots: tone is how close the dots are",
    dark: 0.04,
    rgb: [16, 16, 22],
    lift: 0.55,
    kind: "dots",
    flatAt: Infinity,
    mu: 0.15,
    whiteName: "white ink dots",
    tooth: () => 1,
    habit: [
      { len: 120, w: 6, bend: 0.62, curl: 0.016, taper: 0, soft: 0.1, press: 1, jit: 0.05, dot: 1.1, gap: 3.2 },
      { len: 48, w: 2.5, bend: 0.62, curl: 0.03, taper: 0, soft: 0.1, press: 1, jit: 0.07, dot: 0.8, gap: 2.4 },
    ],
    proposals({ w, straight, base, j, clamp }) {
      return {
        edge: [
          along({ len: j(straight > 0.4 ? 140 : 70), w: j(1.2, 0.1), bend: 0.12, taper: 0, soft: 0.1, press: 1, jit: 0.01, dot: j(0.8, 0.1), gap: j(1.7, 0.1) }),
          along({ len: j(90), w: j(clamp(w * 0.8, 1.5, 4)), bend: 0.9, taper: 0, soft: 0.1, press: 1, jit: 0.02, dot: j(0.9, 0.1), gap: j(2.2, 0.1) }),
          along({ len: j(70), w: j(clamp(w, 2, 6)), bend: 0.5, taper: 0, soft: 0.1, press: 1, jit: 0.03, dot: j(1.4, 0.1), gap: j(2.6, 0.1) }),
          { ...base, w: j(Math.max(1.2, base.w * 0.4)), curl: 0, bend: 0.4, gap: base.gap * 0.7 },
        ],
        mass: [
          along({ len: j(Math.max(60, w * 7)), w: j(clamp(3 * w + 10, 12, 36)), bend: 0.15, taper: 0, soft: 0.1, press: 1, jit: 0.03, dot: j(1.2, 0.1), gap: j(1.3, 0.1) }),
          along({ len: j(Math.max(60, w * 7)), w: j(clamp(3 * w + 10, 12, 36)), bend: 0.4, taper: 0, soft: 0.1, press: 1, jit: 0.04, dot: j(0.9, 0.1), gap: j(3.2, 0.1) }),
          along({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 24)), bend: 0.3, taper: 0, soft: 0.1, press: 1, jit: 0.05, dot: j(1.8, 0.1), gap: j(1.6, 0.1) }),
          { ...base, w: j(base.w * 2.5), curl: 0, gap: base.gap * 0.6 },
        ],
      };
    },
  },

  // Rembrandt's tools: a cut reed pen in brown bistre, a brush of the same ink thinned to a wash, on warm
  // laid paper; he corrected with white bodycolour. The reed is broad across its nib and thin along it, and
  // runs out of ink; the wash dries darker at its edge. His quick shading is a zigzag, not a hatch.
  bistre: {
    key: "bistre",
    label: "Pen & bistre",
    blurb: "a reed pen in brown bistre and a brush of the same ink as wash, on warm paper",
    dark: 0.16,
    rgb: [72, 44, 22],
    paperRGB: [237, 227, 205],
    lift: 0.62,
    kind: "reed",
    flatAt: Infinity,
    mu: 4, // his lines are the drawing: a wrong edge costs as much as a wrong tone
    prefer: { wash: 0.6 }, // a wash looks 40% less good to this hand than it is: he reached for the pen first
    whiteName: "white gouache",
    whiteRGB: [250, 246, 234],
    tooth: (m, g) => (m.kind === "wash" ? 1 - 0.12 * (1 - g) : 1 - (0.08 + 0.55 * m.dry) * (1 - g)),
    habit: [
      { len: 120, w: 3.2, bend: 0.62, curl: 0.016, taper: 0.55, soft: 0.15, press: 0.9, jit: 0.04, dry: 0.25 },
      { len: 48, w: 1.8, bend: 0.62, curl: 0.03, taper: 0.5, soft: 0.15, press: 0.95, jit: 0.05, dry: 0.1 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const reed = (p) => along({ kind: "reed", soft: 0.15, taper: 0.5, jit: 0.03, nib: j(0.65, 0.3), ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.5, taper: 0.35, jit: 0.04, dry: 0, ...p });
      const zig = (p) => ({ mode: "zig", kind: "reed", angle: theta + Math.PI / 2 + (R() - 0.5) * 0.5, bend: 0, taper: 0.3, soft: 0.2, jit: 0.02, dry: 0.15, ...p });
      return {
        edge: [
          reed({ len: j(straight > 0.4 ? 150 : 90), w: j(clamp(w, 1.5, 4.5)), bend: 0.2, press: 0.95, dry: j(0.15) }),
          reed({ len: j(90), w: j(clamp(w * 1.2, 2, 6)), bend: 0.9, press: 0.9, dry: j(0.2) }),
          reed({ len: j(130), w: j(1.3, 0.1), bend: 0.55, press: 0.9, dry: j(0.5, 0.2), taper: 0.3 }), // fast, dry, broken
          reed({ len: j(clamp(w, 2, 6) * 4 + 12), w: j(clamp(w * 1.6, 3, 8)), bend: 0.4, press: 1, dry: 0, taper: 0.7 }), // a loaded accent
          zig({ len: j(40), w: j(1.4, 0.1), zper: j(4), zamp: j(1.15, 0.1), press: 0.85 }),
          { ...base, w: j(Math.max(1.2, base.w * 0.5)), curl: 0, bend: 0.35, len: j(base.len * 0.8) },
        ],
        mass: [
          wash({ len: j(Math.max(70, w * 8)), w: j(clamp(3 * w + 14, 16, 46)), bend: 0.25, press: j(0.3) }),
          wash({ len: j(Math.max(50, w * 6)), w: j(clamp(2 * w + 8, 10, 26)), bend: 0.5, press: j(0.5) }),
          wash({ len: j(Math.max(40, w * 4)), w: j(clamp(2 * w + 6, 8, 20)), bend: 0.4, press: j(0.75), soft: 0.6 }), // a dark, loaded wash
          zig({ len: j(60), w: j(1.3, 0.1), zper: j(3.5), zamp: j(1.2, 0.1), press: 0.8 }),
          zig({ len: j(80), w: j(2, 0.1), zper: j(6), zamp: j(1.05, 0.1), press: 0.75 }),
          { mode: "fixed", kind: "reed", angle: theta + Math.PI / 4, len: j(30), w: j(1.3, 0.1), lines: 5, spacing: j(3), bend: 0, taper: 0.35, soft: 0.2, press: 0.8, jit: 0.02, dry: 0.1 },
        ],
      };
    },
  },

  // Van Gogh's reed pen: a hard cut reed in iron-gall ink (browned with age) on cream paper. His drawing is
  // made of marks, not tone: short dashes laid in rhythmic parallel runs, dots for fields and distance, curls
  // and hooks for foliage and sky, and longer contours for buildings and rock. Almost no wash.
  reedpen: {
    key: "reedpen",
    label: "Reed pen",
    blurb: "a hard reed pen in iron-gall ink: dashes, dots and curls, on cream paper",
    dark: 0.14,
    rgb: [58, 42, 30],
    paperRGB: [240, 233, 214],
    lift: 0.62,
    kind: "reed",
    flatAt: Infinity,
    mu: 1.6, // his tone is built of separate marks: a dash field is right even where no pixel edge matches it
    prefer: { wash: 0.3 },
    whiteName: "white gouache",
    whiteRGB: [250, 247, 238],
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.1 + 0.5 * m.dry) * (1 - g)),
    habit: [
      { len: 120, w: 2.8, bend: 0.62, curl: 0.016, taper: 0.5, soft: 0.12, press: 0.95, jit: 0.04, dry: 0.2 },
      { len: 48, w: 1.6, bend: 0.62, curl: 0.03, taper: 0.5, soft: 0.12, press: 0.95, jit: 0.05, dry: 0.1 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const reed = (p) => along({ kind: "reed", soft: 0.12, taper: 0.45, jit: 0.03, nib: j(0.65, 0.3), ...p });
      // a run of short parallel dashes, the shape of most of his tone
      const dashes = (p) => ({ mode: "fixed", kind: "reed", angle: theta + (R() - 0.5) * 0.6, bend: 0, taper: 0.3, soft: 0.12, jit: 0.03, dry: 0.1, ...p });
      return {
        edge: [
          reed({ len: j(straight > 0.4 ? 140 : 80), w: j(clamp(w, 1.3, 4)), bend: 0.2, press: 0.95, dry: j(0.15) }),
          reed({ len: j(80), w: j(clamp(w, 1.5, 4.5)), bend: 0.9, press: 0.9, dry: j(0.2) }),
          reed({ len: j(14, 0.3), w: j(clamp(w, 1.4, 3.5)), bend: 0.4, press: 1, dry: 0, taper: 0.25 }), // a single dash
          reed({ len: j(26), w: j(1.6, 0.15), bend: 0.3, press: 0.95, curl: j(0.09, 0.3) * (R() < 0.5 ? 1 : -1), taper: 0.5 }), // a hook
          along({ kind: "dots", len: j(60), w: j(1.4, 0.1), bend: 0.6, press: 1, soft: 0.1, dot: j(0.9, 0.15), gap: j(2.2, 0.15) }), // a dotted line
          { ...base, w: j(Math.max(1.2, base.w * 0.55)), curl: 0, bend: 0.35, len: j(base.len * 0.7) },
        ],
        mass: [
          dashes({ len: j(14, 0.25), w: j(clamp(w * 0.6, 1.3, 2.6)), lines: 5, spacing: j(3.2), press: 0.9 }),
          dashes({ len: j(22, 0.25), w: j(clamp(w * 0.5, 1.2, 2.2)), lines: 4, spacing: j(4), press: 0.85, angle: theta + Math.PI / 2 + (R() - 0.5) * 0.5 }),
          along({ kind: "dots", len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 22)), bend: 0.3, press: 1, soft: 0.1, dot: j(1.1, 0.15), gap: j(2.4, 0.15) }), // a dotted field
          reed({ len: j(34), w: j(1.7, 0.15), bend: 0.5, press: 0.9, curl: j(0.12, 0.3) * (R() < 0.5 ? 1 : -1), taper: 0.5, dry: 0.1 }), // a curl
          reed({ len: j(60), w: j(clamp(w * 0.7, 1.5, 3.5)), bend: 0.25, press: 0.9, dry: j(0.3) }), // a longer rhythmic stroke
          { ...base, w: j(clamp(base.w * 1.3, 2, 5)), curl: 0, len: j(base.len * 0.5) },
        ],
      };
    },
  },

  // Cézanne's graphite: a soft pencil on white wove sketchbook paper. His tone is the constructive stroke,
  // patches of parallel hatching laid at one steady slant (lower left to upper right) whatever the form does;
  // his contours are restated, two or three lines where one would do; the touch is light and it never goes black.
  cezpencil: {
    key: "cezpencil",
    label: "Graphite, constructive",
    blurb: "a soft pencil: patches of parallel strokes at one steady slant, and contours restated",
    dark: 0.3,
    rgb: [50, 52, 58],
    paperRGB: [246, 243, 234],
    lift: 0.72,
    kind: "point",
    flatAt: Infinity,
    mu: 1.6,
    steadyHatch: true,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (0.55 + 0.2 * m.soft) * (1 - g),
    habit: [
      { len: 110, w: 2.2, bend: 0.62, curl: 0.016, taper: 0.7, soft: 0.35, press: 0.55, jit: 0.04 },
      { len: 44, w: 1.3, bend: 0.62, curl: 0.03, taper: 0.7, soft: 0.3, press: 0.6, jit: 0.06 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const slant = -0.95 + (R() - 0.5) * 0.35; // his "/" : up and to the right
      const patch = (p) => ({ mode: "fixed", angle: slant, bend: 0, taper: 0.35, soft: 0.3, jit: 0.02, ...p });
      const contour = (p) => along({ soft: 0.3, taper: 0.45, jit: 0.02, ...p });
      return {
        edge: [
          contour({ len: j(straight > 0.4 ? 130 : 70), w: j(clamp(w * 0.6, 1, 2.4)), bend: 0.2, press: 0.75 }),
          contour({ len: j(80), w: j(1.2, 0.1), bend: 0.85, press: 0.7, lines: 2, spacing: j(1.8) }), // a contour said twice
          contour({ len: j(60), w: j(1.1, 0.1), bend: 0.8, press: 0.65, lines: 3, spacing: j(1.6) }), // and three times
          contour({ len: j(clamp(w, 1.2, 4) * 4 + 10), w: j(clamp(w * 0.8, 1.2, 3)), bend: 0.3, press: 0.7, jit: 0.2 }),
          { ...base, w: j(Math.max(1, base.w * 0.55)), curl: 0, bend: 0.35, len: j(base.len * 0.8) },
        ],
        mass: [
          patch({ len: j(22, 0.25), w: j(clamp(w * 0.45, 1, 1.8)), lines: 6, spacing: j(2.4), press: 0.6 }),
          patch({ len: j(30, 0.25), w: j(1.2, 0.1), lines: 8, spacing: j(2), press: 0.55 }),
          patch({ len: j(16, 0.25), w: j(1.5, 0.1), lines: 5, spacing: j(3), press: 0.75 }),
          patch({ len: j(24, 0.2), w: j(1.1, 0.1), lines: 6, spacing: j(2.2), press: 0.45, angle: slant + 0.5 }), // a patch at a nearby slant
          contour({ len: j(Math.max(40, w * 5)), w: j(clamp(w * 0.5, 1, 2)), bend: 0.4, press: 0.5, lines: 4, spacing: j(2.6) }), // hatching that follows
        ],
      };
    },
  },

  // Dürer's pen: a quill in brown ink, with an engraver's discipline. Contours taper to a point or end in a
  // small hooked tail; hatching curves across the form, following its surface, or runs along it; shadows are
  // cross-hatched in layers, and the darkest places closed up with fine parallel lines. No wash.
  durerpen: {
    key: "durerpen",
    label: "Quill pen",
    blurb: "a quill in brown ink: tapering contours, hatching that curves with the form, cross-hatching",
    dark: 0.12,
    rgb: [68, 46, 30],
    paperRGB: [243, 238, 226],
    lift: 0.62,
    kind: "reed",
    flatAt: Infinity,
    mu: 1.8, // at 3, fine hatching (many small edges) never paid and the hand learned only contours
    prefer: { wash: 0.2 },
    whiteName: "white heightening",
    whiteRGB: [252, 250, 244],
    tooth: (m, g) => 1 - (0.08 + 0.4 * m.dry) * (1 - g),
    habit: [
      { len: 120, w: 2.2, bend: 0.62, curl: 0.016, taper: 0.8, soft: 0.1, press: 0.95, jit: 0.03, dry: 0.1, nib: 0.9 },
      { len: 48, w: 1.3, bend: 0.62, curl: 0.03, taper: 0.8, soft: 0.1, press: 0.95, jit: 0.04, dry: 0, nib: 0.9 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const quill = (p) => along({ kind: "reed", soft: 0.08, taper: 0.8, jit: 0.02, nib: j(0.9, 0.3), dry: 0, ...p });
      const hatch = (p) => ({ kind: "reed", soft: 0.1, taper: 0.55, jit: 0.02, dry: 0, nib: 0.9, ...p });
      return {
        edge: [
          quill({ len: j(straight > 0.4 ? 150 : 90), w: j(clamp(w * 0.7, 1, 2.8)), bend: 0.2, press: 0.95 }),
          quill({ len: j(100), w: j(clamp(w * 0.8, 1.1, 3)), bend: 0.92, press: 0.95 }), // a long contour that follows
          quill({ len: j(120), w: j(0.9, 0.1), bend: 0.7, press: 0.9, taper: 0.9 }), // a fine one, tapering away
          quill({ len: j(36), w: j(clamp(w, 1.3, 3)), bend: 0.5, press: 1, curl: j(0.06, 0.3) * (R() < 0.5 ? 1 : -1), taper: 0.9 }), // a hooked tail
          { ...base, w: j(Math.max(1, base.w * 0.6)), curl: 0, bend: 0.4, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch({ mode: "across", len: j(28, 0.25), w: j(clamp(w * 0.4, 0.9, 1.6)), lines: 6, spacing: j(2.2), bend: 0.7, press: 0.85 }), // curving across the form
          hatch({ mode: "along", len: j(40, 0.25), w: j(1, 0.1), lines: 5, spacing: j(2.4), bend: 0.8, press: 0.8 }), // running with the form
          hatch({ mode: "fixed", angle: theta + Math.PI / 4 + (R() - 0.5) * 0.3, len: j(26, 0.25), w: j(1, 0.1), lines: 7, spacing: j(2.2), bend: 0, press: 0.85 }),
          hatch({ mode: "fixed", angle: theta - Math.PI / 4 + (R() - 0.5) * 0.3, len: j(26, 0.25), w: j(1, 0.1), lines: 7, spacing: j(2.2), bend: 0, press: 0.85 }), // its cross
          hatch({ mode: "across", len: j(20, 0.25), w: j(0.9, 0.1), lines: 8, spacing: j(1.6), bend: 0.6, press: 0.95 }), // closed up, for the darkest places
        ],
      };
    },
  },

  // A fine pen in black ink (a technical or fine nib pen, as in Russell Parrish's floating-town drawings):
  // an even line that barely tapers, ruled straight edges beside freehand ones, and tone built from close
  // parallel hatching that runs with the planes (boards, clapboard, shingle) and is cross-hatched for the
  // darks. No wash, no hooked tails.
  finepen: {
    key: "finepen",
    label: "Fine pen",
    blurb: "a fine pen in black ink: even lines, ruled edges, close hatching with the planes, cross-hatched darks",
    dark: 0.06,
    rgb: [24, 23, 26],
    paperRGB: [246, 245, 241],
    lift: 0.62,
    kind: "reed",
    flatAt: Infinity,
    mu: 1.8,
    prefer: { wash: 0.2 },
    whiteName: "white ink",
    whiteRGB: [253, 253, 251],
    tooth: (m, g) => 1 - (0.05 + 0.3 * m.dry) * (1 - g),
    habit: [
      { len: 120, w: 1.6, bend: 0.62, curl: 0.012, taper: 0.2, soft: 0.06, press: 0.95, jit: 0.02, dry: 0, nib: 0.95 },
      { len: 44, w: 1.0, bend: 0.62, curl: 0.02, taper: 0.2, soft: 0.06, press: 0.95, jit: 0.03, dry: 0, nib: 0.95 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const pen = (p) => along({ kind: "reed", soft: 0.05, taper: 0.2, jit: 0.015, nib: 0.95, dry: 0, ...p });
      const hatch = (p) => ({ kind: "reed", soft: 0.06, taper: 0.15, jit: 0.015, dry: 0, nib: 0.95, ...p });
      return {
        edge: [
          pen({ len: j(straight > 0.4 ? 170 : 90), w: j(clamp(w * 0.6, 0.9, 2.2)), bend: 0.05, jit: 0.004, press: 0.95 }), // ruled
          pen({ len: j(100), w: j(clamp(w * 0.7, 0.9, 2.4)), bend: 0.9, press: 0.95 }), // a freehand contour that follows
          pen({ len: j(110), w: j(0.8, 0.1), bend: 0.6, press: 0.9 }), // a fine one
          pen({ len: j(24), w: j(clamp(w * 0.8, 1, 2.2)), bend: 0.3, press: 1 }), // a short tick: a board end, a window bar
          { ...base, w: j(Math.max(0.9, base.w * 0.5)), curl: 0, bend: 0.3, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch({ mode: "along", len: j(36, 0.25), w: j(0.9, 0.1), lines: 7, spacing: j(2.0), bend: 0.85, press: 0.85 }), // with the plane: boards
          hatch({ mode: "fixed", angle: Math.PI / 2 + (R() - 0.5) * 0.15, len: j(30, 0.25), w: j(0.9, 0.1), lines: 8, spacing: j(1.9), bend: 0, press: 0.85 }), // upright
          hatch({ mode: "fixed", angle: theta + Math.PI / 4 + (R() - 0.5) * 0.3, len: j(26, 0.25), w: j(0.9, 0.1), lines: 8, spacing: j(1.9), bend: 0, press: 0.85 }),
          hatch({ mode: "fixed", angle: theta - Math.PI / 4 + (R() - 0.5) * 0.3, len: j(26, 0.25), w: j(0.9, 0.1), lines: 8, spacing: j(1.9), bend: 0, press: 0.85 }), // its cross
          hatch({ mode: "across", len: j(18, 0.25), w: j(0.8, 0.1), lines: 9, spacing: j(1.4), bend: 0.5, press: 0.95 }), // closed up, for the darkest places
        ],
      };
    },
  },

  // Ingres's graphite: a hard, sharp pencil on smooth wove paper, silvery rather than black. One long pure
  // contour where another hand would search; the face modelled in fine close strokes that follow the form,
  // softened with a stump; the costume set down fast and loose, and most of the sheet left as paper.
  ingres: {
    key: "ingres",
    label: "Graphite, fine",
    blurb: "a hard sharp pencil: long pure contours, close fine modelling in the face, the rest left open",
    dark: 0.36, // silvery: his darkest is a grey
    quiet: 0.14, // foxing and stains on the old sheets are paper, not tone (a share of each sheet's range)
    rgb: [56, 58, 64],
    paperRGB: [247, 244, 236],
    lift: 0.85,
    kind: "point",
    flatAt: Infinity,
    mu: 2.2, // a line drawing first: an edge has to pay
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (0.3 + 0.35 * m.soft) * (1 - g),
    habit: [
      { len: 130, w: 1.1, bend: 0.7, curl: 0.012, taper: 0.6, soft: 0.2, press: 0.55, jit: 0.02 },
      { len: 44, w: 0.9, bend: 0.62, curl: 0.03, taper: 0.6, soft: 0.2, press: 0.6, jit: 0.03 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const line = (p) => along({ soft: 0.15, taper: 0.6, jit: 0.012, ...p });
      return {
        edge: [
          line({ len: j(straight > 0.4 ? 170 : 110), w: j(clamp(w * 0.4, 0.8, 1.3)), bend: 0.92, press: 0.7 }), // the long contour that follows
          line({ len: j(140), w: j(0.7, 0.1), bend: 0.85, press: 0.5, taper: 0.8 }), // a fine one, fading at both ends
          line({ len: j(120), w: j(0.9, 0.1), bend: 0.45, press: 0.4, jit: 0.04, taper: 0.4 }), // a quick loose line for cloth
          line({ len: j(clamp(w, 1, 3) * 4 + 8), w: j(clamp(w * 0.6, 1, 1.8)), bend: 0.6, press: 0.9, taper: 0.7 }), // an accent: lash, nostril, lip
          { ...base, w: j(Math.max(0.9, base.w * 0.5)), curl: 0, bend: 0.5, len: j(base.len * 0.9) },
        ],
        mass: [
          hatch({ mode: "along", len: j(26, 0.25), w: j(0.8, 0.1), lines: 7, spacing: j(1.5), bend: 0.8, press: 0.55, soft: 0.3 }), // close strokes that follow the form
          hatch({ mode: "across", len: j(18, 0.25), w: j(0.8, 0.1), lines: 8, spacing: j(1.3), bend: 0.65, press: 0.6, soft: 0.3 }), // curving across it
          hatch({ mode: "fixed", angle: theta + Math.PI / 4 + (R() - 0.5) * 0.4, len: j(34, 0.25), w: j(1, 0.1), lines: 6, spacing: j(2.4), press: 0.45 }), // quick diagonal shading, in the cloth
          line({ len: j(Math.max(30, w * 4)), w: j(clamp(w + 4, 5, 12)), bend: 0.6, press: 0.3, soft: 0.95, taper: 0.4 }), // the stump
          hatch({ mode: "along", len: j(16, 0.25), w: j(0.9, 0.1), lines: 6, spacing: j(1.1), bend: 0.7, press: 0.8, soft: 0.25 }), // closed up, for hair and the darkest eye
        ],
      };
    },
  },

  // Goya's brush: the point of a brush in carbon black or brown ink, from his private albums. Tone is wash,
  // laid flat in two or three graded layers and left to dry with a hard edge; contours swell and thin with
  // the brush's pressure; a few heavy dark strokes place the accents. Almost no hatching.
  goyabrush: {
    key: "goyabrush",
    label: "Brush and wash",
    blurb: "the point of a brush: swelling contours, flat graded washes, heavy dark accents",
    dark: 0.1,
    rgb: [56, 44, 36],
    paperRGB: [245, 241, 231],
    lift: 0.62,
    quiet: 0.08,
    keepRange: 0.5, // his washes are values: a pale grey album sheet stays paler than a dark one
    kind: "brush",
    flatAt: Infinity,
    mu: 2.4, // faces and hands are drawn with the point; a cheap wash must not stand in for them
    prefer: { wash: 0.9 },
    whiteName: "scraped lights",
    tooth: (m, g) => 1 - (0.06 + 0.6 * m.dry) * (1 - g),
    habit: [
      { len: 120, w: 2.6, bend: 0.62, curl: 0.016, taper: 0.75, soft: 0.12, press: 0.9, jit: 0.03, dry: 0.1 },
      { len: 46, w: 1.4, bend: 0.62, curl: 0.03, taper: 0.7, soft: 0.1, press: 0.95, jit: 0.04, dry: 0 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const point = (p) => along({ kind: "brush", soft: 0.1, taper: 0.75, jit: 0.02, dry: 0, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.22, taper: 0.3, jit: 0.03, dry: 0, ...p });
      return {
        edge: [
          point({ len: j(straight > 0.4 ? 140 : 90), w: j(clamp(w, 1.4, 4)), bend: 0.85, press: 0.9 }), // a swelling contour that follows
          point({ len: j(110), w: j(1.2, 0.1), bend: 0.7, press: 0.85, taper: 0.9 }), // the fine point, tapering out
          point({ len: j(clamp(w, 2, 6) * 3 + 10), w: j(clamp(w * 1.6, 3, 8)), bend: 0.5, press: 1, taper: 0.5 }), // a heavy dark accent
          point({ len: j(70), w: j(clamp(w * 1.3, 2, 6)), bend: 0.5, press: 0.85, dry: 0.6 }), // a dry, broken stroke
          point({ len: j(22, 0.3), w: j(0.9, 0.1), bend: 0.6, press: 0.95, taper: 0.8 }), // the very tip: an eye, a mouth, a finger
          { ...base, w: j(Math.max(1.2, base.w * 0.6)), curl: 0, bend: 0.5, len: j(base.len * 0.8), dry: 0 },
        ],
        mass: [
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(1.5 * w + 8, 10, 26)), bend: 0.3, press: j(0.35), taper: 0.15 }), // a pale wash, held inside the form
          wash({ len: j(Math.max(50, w * 6)), w: j(clamp(1.5 * w + 6, 8, 22)), bend: 0.5, press: j(0.5) }), // the middle layer
          wash({ len: j(Math.max(40, w * 4)), w: j(clamp(1.2 * w + 4, 5, 14)), bend: 0.45, press: j(0.8), soft: 0.2 }), // the dark, last
          point({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 2, 4, 12)), bend: 0.5, press: 0.9, taper: 0.4 }), // a broad brushed shadow
        ],
      };
    },
  },

  // Seurat's conté crayon on laid Michallet paper: tone without line. A greasy black crayon rubbed across
  // the paper's grain catches only its tops, so every mass is a mist of black and white; strokes cross in
  // all directions and no contour is drawn: a form's edge is where one tone meets another.
  seurat: {
    key: "seurat",
    label: "Conté crayon",
    blurb: "conté crayon over the paper's grain: tone without line, forms edged by tone against tone",
    dark: 0.05,
    rgb: [26, 24, 23],
    paperRGB: [242, 237, 226],
    lift: 0.6,
    quiet: 0.04,
    paperAt: 0.985, // most of a Seurat is dark: only his lightest passages are bare paper
    kind: "stick",
    flatAt: 7,
    mu: 0.9, // he draws masses, not edges
    whiteName: "the paper",
    tooth: (m, g) => 1 - (0.8 + 0.15 * m.soft) * (1 - g), // the crayon rides the grain
    habit: [
      { len: 90, w: 6, bend: 0.5, curl: 0.016, taper: 0.3, soft: 0.6, press: 0.6, jit: 0.06 },
      { len: 40, w: 3.5, bend: 0.5, curl: 0.03, taper: 0.3, soft: 0.55, press: 0.7, jit: 0.08 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const rub = (p) => ({ mode: "fixed", bend: 0.05, taper: 0.25, soft: 0.6, jit: 0.08, ...p });
      const a = R() * Math.PI;
      return {
        edge: [
          along({ len: j(straight > 0.4 ? 90 : 50), w: j(clamp(w * 1.4, 3, 8)), bend: 0.6, taper: 0.25, soft: 0.65, press: 0.75, jit: 0.04 }), // a tone laid along an edge
          along({ len: j(40), w: j(clamp(w, 2.5, 6)), bend: 0.5, taper: 0.3, soft: 0.5, press: 0.9, jit: 0.05 }), // pressed darker against a light
          { ...base, w: j(clamp(base.w * 1.2, 3, 8)), curl: 0, bend: 0.4, len: j(base.len * 0.7), soft: 0.6 },
        ],
        mass: [
          rub({ angle: a, len: j(40, 0.3), w: j(clamp(w, 3, 7)), lines: 5, spacing: j(4), press: 0.55 }), // a veil of strokes
          rub({ angle: a + Math.PI / 2 + (R() - 0.5) * 0.6, len: j(40, 0.3), w: j(clamp(w, 3, 7)), lines: 5, spacing: j(4), press: 0.6 }), // crossed
          rub({ angle: R() * Math.PI, len: j(30, 0.3), w: j(4, 0.15), lines: 7, spacing: j(3), press: 0.85, jit: 0.12 }), // worked dense, for black
          along({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 8, 10, 26)), bend: 0.4, taper: 0.3, soft: 0.85, press: 0.5, jit: 0.05 }), // the side of the crayon
        ],
      };
    },
  },

  // Watteau's red chalk (sanguine) on cream laid paper: a sharpened point, quick and alive. Contours flick
  // and hook, are pressed hard at a turn and lifted on a light; shading is parallel hatching on a rising
  // diagonal, closer where it darkens; the chalk never goes darker than its own red.
  sanguine: {
    key: "sanguine",
    label: "Red chalk",
    blurb: "a red chalk point: flicking contours pressed at the turns, diagonal hatching for shade",
    dark: 0.34,
    rgb: [172, 70, 48],
    paperRGB: [246, 239, 226],
    lift: 0.72,
    quiet: 0.1,
    keepRange: 0.3,
    kind: "stick",
    flatAt: Infinity,
    mu: 2,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (0.4 + 0.3 * m.soft) * (1 - g),
    habit: [
      { len: 110, w: 2, bend: 0.65, curl: 0.02, taper: 0.7, soft: 0.25, press: 0.7, jit: 0.04 },
      { len: 40, w: 1.4, bend: 0.62, curl: 0.04, taper: 0.7, soft: 0.25, press: 0.75, jit: 0.05 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const line = (p) => along({ soft: 0.25, taper: 0.7, jit: 0.03, ...p });
      const slant = -0.9 + (R() - 0.5) * 0.4; // rising to the right
      return {
        edge: [
          line({ len: j(straight > 0.4 ? 120 : 70), w: j(clamp(w * 0.6, 1.1, 2.6)), bend: 0.85, press: 0.8 }), // a contour that follows
          line({ len: j(34), w: j(1.6, 0.1), bend: 0.4, press: 0.9, curl: j(0.1, 0.3) * (R() < 0.5 ? 1 : -1), taper: 0.8 }), // a flick, hooked
          line({ len: j(clamp(w, 1.5, 4) * 3 + 8), w: j(clamp(w * 0.9, 1.6, 3.2)), bend: 0.5, press: 1, taper: 0.6 }), // pressed hard at a turn
          line({ len: j(100), w: j(1, 0.1), bend: 0.75, press: 0.55, taper: 0.85 }), // lifted, on a light
          { ...base, w: j(Math.max(1.1, base.w * 0.6)), curl: 0, bend: 0.5, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch(slant, j(22, 0.25), j(clamp(w * 0.4, 1, 1.8)), 6, j(2.6), 0.75, { soft: 0.3 }), // parallel hatching
          hatch(slant + (R() - 0.5) * 0.3, j(16, 0.25), j(1.2, 0.1), 7, j(1.8), 0.9, { soft: 0.25 }), // closer, darker
          hatch(slant, j(34, 0.25), j(1.4, 0.1), 5, j(3.6), 0.6, { soft: 0.35 }), // open, for half-tone
          line({ len: j(Math.max(30, w * 4)), w: j(clamp(w + 4, 5, 10)), bend: 0.5, press: 0.45, soft: 0.8, taper: 0.4 }), // rubbed with a finger
        ],
      };
    },
  },

  // Giambattista Tiepolo's pen and wash: a quick pen in brown ink, broken and staccato (a line stops, hooks,
  // starts again), under washes of golden brown that do the real work, laid broad and fast and left with
  // the white paper as the light. The most luminous of the wash hands.
  tiepolo: {
    key: "tiepolo",
    label: "Pen and golden wash",
    blurb: "a quick broken pen line under broad golden-brown washes; the paper is the light",
    dark: 0.22,
    rgb: [118, 76, 38],
    paperRGB: [247, 242, 230],
    lift: 0.7,
    quiet: 0.06,
    keepRange: 0.5,
    kind: "reed",
    flatAt: Infinity,
    mu: 1.8,
    prefer: { wash: 1.2 },
    whiteName: "the paper",
    whiteRGB: [252, 249, 240],
    tooth: (m, g) => 1 - (0.06 + 0.4 * m.dry) * (1 - g),
    habit: [
      { len: 100, w: 1.8, bend: 0.62, curl: 0.02, taper: 0.6, soft: 0.1, press: 0.9, jit: 0.04, dry: 0.1, nib: 0.7 },
      { len: 36, w: 1.3, bend: 0.62, curl: 0.05, taper: 0.6, soft: 0.1, press: 0.95, jit: 0.05, dry: 0, nib: 0.7 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const pen = (p) => along({ kind: "reed", soft: 0.1, taper: 0.6, jit: 0.04, nib: j(0.7, 0.3), dry: 0, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.3, taper: 0.3, jit: 0.03, dry: 0, ...p });
      return {
        edge: [
          pen({ len: j(straight > 0.4 ? 80 : 45), w: j(clamp(w * 0.6, 1, 2.4)), bend: 0.8, press: 0.9 }), // a short run of contour
          pen({ len: j(26), w: j(1.4, 0.1), bend: 0.5, press: 0.95, curl: j(0.1, 0.3) * (R() < 0.5 ? 1 : -1) }), // a hook
          pen({ len: j(14, 0.3), w: j(1.6, 0.1), bend: 0.3, press: 1, taper: 0.3 }), // a stab, a dot of an eye
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 1.5, 4, 12)), bend: 0.7, press: j(0.7) }), // a shadow brushed along an edge
          { ...base, w: j(Math.max(1, base.w * 0.6)), curl: 0, bend: 0.5, len: j(base.len * 0.6) },
        ],
        mass: [
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(2 * w + 10, 12, 30)), bend: 0.35, press: j(0.35) }), // a broad pale wash
          wash({ len: j(Math.max(40, w * 5)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.6) }), // the middle tone
          wash({ len: j(Math.max(30, w * 3)), w: j(clamp(w + 4, 5, 12)), bend: 0.5, press: j(0.85), soft: 0.2 }), // the dark, in the folds
        ],
      };
    },
  },

  // Hokusai's brush: sumi ink from a pointed brush on toned paper, the line itself the drawing. A stroke swells
  // and thins as the brush is pressed and lifted, starts with a hook or a nail-head and ends in a point; faces
  // and hands are hairlines; a robe or a deer is one flat black mass; hair, fur and weed are dry-brush streaks.
  hokusai: {
    key: "hokusai",
    label: "Brush line",
    blurb: "sumi from a pointed brush: strokes that swell and thin, hairlines, flat blacks, dry-brush streaks",
    dark: 0.07,
    rgb: [30, 28, 28],
    paperRGB: [244, 238, 224],
    lift: 0.62,
    quiet: 0.08,
    keepRange: 0.3,
    kind: "brush",
    flatAt: Infinity,
    mu: 2.4, // a line drawing: the edge has to pay
    prefer: { wash: 0.8 },
    whiteName: "white gofun",
    tooth: (m, g) => 1 - (0.05 + 0.75 * m.dry) * (1 - g),
    habit: [
      { len: 130, w: 2.2, bend: 0.7, curl: 0.016, taper: 0.85, soft: 0.06, press: 0.95, jit: 0.02, dry: 0 },
      { len: 48, w: 1.3, bend: 0.65, curl: 0.03, taper: 0.8, soft: 0.06, press: 1, jit: 0.03, dry: 0 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.06, taper: 0.85, jit: 0.02, dry: 0, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 150 : 100), w: j(clamp(w * 0.9, 1.4, 4.5)), bend: 0.9, press: 0.95 }), // a stroke that swells and thins along the form
          brush({ len: j(120), w: j(0.9, 0.1), bend: 0.8, press: 0.9, taper: 0.9 }), // a hairline, for a face or a hand
          brush({ len: j(36), w: j(clamp(w, 2, 5)), bend: 0.4, press: 1, curl: j(0.12, 0.3) * (R() < 0.5 ? 1 : -1), taper: 0.75 }), // a hooked start
          brush({ len: j(clamp(w, 2, 6) * 3 + 8), w: j(clamp(w * 1.7, 3, 9)), bend: 0.4, press: 1, taper: 0.55 }), // a pressed accent, a nail-head
          brush({ len: j(90), w: j(clamp(w * 1.4, 2.5, 7)), bend: 0.6, press: 0.85, dry: 0.7, taper: 0.6 }), // dry brush: hair, fur, weed
          { ...base, w: j(Math.max(1, base.w * 0.6)), curl: 0, bend: 0.6, len: j(base.len * 0.9), dry: 0 },
        ],
        mass: [
          brush({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 22)), bend: 0.5, press: 1, taper: 0.35 }), // a flat black mass
          brush({ len: j(60), w: j(clamp(w * 1.8, 4, 12)), bend: 0.4, press: 0.9, dry: 0.8, taper: 0.5, lines: 3, spacing: j(3) }), // streaks of dry brush
          along({ kind: "wash", len: j(Math.max(50, w * 6)), w: j(clamp(1.5 * w + 8, 10, 24)), bend: 0.4, taper: 0.3, soft: 0.2, press: j(0.4), jit: 0.03, dry: 0 }), // a grey wash
          brush({ len: j(26, 0.3), w: j(1.1, 0.1), bend: 0.5, press: 0.95, taper: 0.8, lines: 4, spacing: j(2.6) }), // a run of short parallel strokes
        ],
      };
    },
  },

  // Victor Hugo's ink: brown and black ink and wash used as matter as much as line. Washes pooled and left to
  // dry with a tide line, blots folded or pressed, spatter flicked from the brush, dry brush dragged for wind
  // and frottage, and a nervous pen for a caricature or a tower; his nights are nearly black.
  hugo: {
    key: "hugo",
    label: "Ink, blot and wash",
    blurb: "pooled washes with tide lines, blots, spatter, dragged dry brush, a nervous pen; nights near black",
    dark: 0.06,
    rgb: [44, 34, 26],
    paperRGB: [242, 236, 222],
    lift: 0.6,
    keepRange: 0.45, // a washed ground is part of the drawing: keep (some of) its value
    paperAt: 0.95, // several sheets are mostly night, or washed all over
    kind: "brush",
    flatAt: Infinity,
    mu: 1.4,
    prefer: { wash: 1.2 },
    whiteName: "scraped lights",
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.05 + 0.75 * m.dry) * (1 - g)),
    habit: [
      { len: 110, w: 2.6, bend: 0.6, curl: 0.02, taper: 0.6, soft: 0.12, press: 0.95, jit: 0.05, dry: 0.1 },
      { len: 44, w: 1.4, bend: 0.6, curl: 0.04, taper: 0.6, soft: 0.1, press: 1, jit: 0.06, dry: 0 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const pen = (p) => along({ kind: "reed", soft: 0.08, taper: 0.55, jit: 0.06, nib: j(0.6, 0.3), dry: 0, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.25, taper: 0.25, jit: 0.05, dry: 0, ...p });
      const brush = (p) => along({ kind: "brush", soft: 0.1, taper: 0.6, jit: 0.05, dry: 0, ...p });
      return {
        edge: [
          pen({ len: j(straight > 0.4 ? 100 : 60), w: j(clamp(w * 0.7, 1.1, 3)), bend: 0.75, press: 0.95 }), // a nervous pen contour
          pen({ len: j(30), w: j(1.4, 0.1), bend: 0.4, press: 1, curl: j(0.12, 0.4) * (R() < 0.5 ? 1 : -1) }), // a scratched hook
          brush({ len: j(clamp(w, 2, 6) * 3 + 10), w: j(clamp(w * 1.6, 3, 9)), bend: 0.5, press: 1, taper: 0.4 }), // a black accent
          brush({ len: j(90), w: j(clamp(w * 1.3, 3, 8)), bend: 0.3, press: 0.9, dry: 0.8, taper: 0.5 }), // dry brush dragged
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 1.5, 4, 12)), bend: 0.6, press: j(0.75) }), // a dark run of wash along an edge
          { ...base, w: j(Math.max(1.2, base.w * 0.6)), curl: 0, bend: 0.5, len: j(base.len * 0.7), dry: 0 },
        ],
        mass: [
          wash({ len: j(clamp(1.4 * w + 20, 24, 50)), w: j(clamp(3 * w + 16, 20, 48)), bend: 0.2, press: j(0.4), soft: 0.12, jit: 0.02 }), // a pool of wash, left with a hard tide line
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(3 * w + 16, 20, 48)), bend: 0.15, press: j(0.3), soft: 0.12, jit: 0.02 }), // a broad wash laid across the ground
          wash({ len: j(clamp(w + 10, 12, 30)), w: j(clamp(2 * w + 10, 12, 30)), bend: 0.4, press: j(0.9), soft: 0.15 }), // a blot, near black
          brush({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 20)), bend: 0.4, press: 1, taper: 0.3 }), // night: a flat black
          brush({ len: j(70), w: j(clamp(w * 2, 5, 14)), bend: 0.2, press: 0.85, dry: 0.85, taper: 0.4, lines: 3, spacing: j(4) }), // streaks of dry brush: wind, frottage
          along({ kind: "dots", len: j(50), w: j(clamp(2 * w + 6, 8, 20)), bend: 0.4, press: 1, soft: 0.1, dot: j(1.6, 0.4), gap: j(3.5, 0.4), jit: 0.3 }), // spatter flicked from the brush
        ],
      };
    },
  },

  // Shitao's ink: a Chinese brush on paper, from hairline to wet blot. Figures are drawn in fine even lines;
  // rock and mountain are built of texture strokes (cun), short and dry, laid along the form, and dotted with
  // moss dots; a bamboo leaf is one pressed stroke tapering to a point; ink goes from pale and wet to dry black.
  shitao: {
    key: "shitao",
    label: "Chinese brush",
    blurb: "a Chinese brush: hairline figures, dry texture strokes for rock, moss dots, tapering leaf strokes",
    dark: 0.08,
    rgb: [34, 33, 34],
    paperRGB: [243, 239, 228],
    lift: 0.62,
    quiet: 0.015, // his figure lines are faint: almost nothing is paper-stain
    keepRange: 0.15,
    kind: "brush",
    flatAt: Infinity,
    mu: 2.6,
    whiteName: "the paper",
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.05 + 0.75 * m.dry) * (1 - g)),
    habit: [
      { len: 110, w: 1.6, bend: 0.65, curl: 0.02, taper: 0.7, soft: 0.08, press: 0.9, jit: 0.03, dry: 0.1 },
      { len: 40, w: 1.1, bend: 0.62, curl: 0.04, taper: 0.7, soft: 0.08, press: 0.95, jit: 0.04, dry: 0.2 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.08, taper: 0.7, jit: 0.03, dry: 0, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 120 : 80), w: j(0.9, 0.1), bend: 0.85, press: 0.8, taper: 0.5 }), // the even hairline of a figure
          brush({ len: j(60), w: j(clamp(w * 0.8, 1.2, 3)), bend: 0.75, press: 0.9, dry: 0.5 }), // a dry contour of rock
          brush({ len: j(18, 0.3), w: j(clamp(w * 0.7, 1.2, 2.6)), bend: 0.5, press: 0.85, dry: 0.7, taper: 0.5 }), // a texture stroke (cun)
          brush({ len: j(46), w: j(clamp(w * 1.5, 2.5, 7)), bend: 0.3, press: 1, taper: 0.95 }), // a leaf: pressed, then lifted to a point
          { ...base, w: j(Math.max(0.9, base.w * 0.6)), curl: 0, bend: 0.6, len: j(base.len * 0.8) },
        ],
        mass: [
          brush({ len: j(16, 0.3), w: j(1.6, 0.15), bend: 0.4, press: 0.85, dry: 0.7, taper: 0.5, lines: 5, spacing: j(3) }), // a cluster of texture strokes
          along({ kind: "dots", len: j(40), w: j(clamp(w + 6, 8, 18)), bend: 0.4, press: 1, soft: 0.1, dot: j(1.5, 0.3), gap: j(3.5, 0.3), jit: 0.25 }), // moss dots
          along({ kind: "wash", len: j(Math.max(40, w * 5)), w: j(clamp(1.5 * w + 8, 10, 26)), bend: 0.35, taper: 0.3, soft: 0.25, press: j(0.4), jit: 0.03, dry: 0 }), // pale wet ink
          brush({ len: j(40), w: j(clamp(w * 1.4, 3, 8)), bend: 0.4, press: 1, taper: 0.9, lines: 3, spacing: j(5) }), // a spray of leaves
          brush({ len: j(Math.max(30, w * 4)), w: j(clamp(2 * w + 4, 6, 16)), bend: 0.4, press: 0.95, dry: 0.4, taper: 0.4 }), // dark wet ink, worked into the rock
        ],
      };
    },
  },

  // Menzel's carpenter's pencil: a broad flat lead of soft graphite, used on its edge for a sharp line and flat
  // for a broad grey; tone is scribbled fast, often zigzag, then smudged with the stump or a thumb; the darks
  // are rich and the accents quick. Reportage: speed shows.
  menzel: {
    key: "menzel",
    label: "Carpenter's pencil",
    blurb: "a broad soft lead: sharp edge lines, flat greys, fast zigzag scribble, stump smudges, rich darks",
    dark: 0.14,
    rgb: [50, 50, 54],
    paperRGB: [242, 236, 222],
    lift: 0.62,
    quiet: 0.06,
    kind: "stick",
    flatAt: 6,
    mu: 2,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (m.flat ? 0.6 : 0.3 + 0.35 * m.soft) * (1 - g),
    habit: [
      { len: 100, w: 2, bend: 0.62, curl: 0.02, taper: 0.5, soft: 0.25, press: 0.8, jit: 0.04 },
      { len: 40, w: 1.4, bend: 0.62, curl: 0.04, taper: 0.5, soft: 0.25, press: 0.85, jit: 0.05 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const lead = (p) => along({ soft: 0.25, taper: 0.45, jit: 0.04, ...p });
      const zig = (p) => ({ mode: "zig", angle: theta + Math.PI / 2 + (R() - 0.5) * 0.6, bend: 0, taper: 0.3, soft: 0.35, jit: 0.04, ...p });
      return {
        edge: [
          lead({ len: j(straight > 0.4 ? 110 : 60), w: j(clamp(w * 0.6, 1.1, 2.6)), bend: 0.8, press: 0.9 }), // the edge of the lead: a sharp line
          lead({ len: j(70), w: j(1.3, 0.1), bend: 0.6, press: 0.8, jit: 0.08, lines: 2, spacing: j(2.4) }), // a quick restated line
          lead({ len: j(clamp(w, 1.5, 4) * 3 + 8), w: j(clamp(w * 1.2, 2, 4.5)), bend: 0.5, press: 1, taper: 0.4 }), // a dark accent
          lead({ len: j(50), w: j(clamp(w * 2, 4, 9)), bend: 0.5, press: 0.8, soft: 0.4 }), // the flat of the lead along a form
          { ...base, w: j(Math.max(1.1, base.w * 0.6)), curl: 0, bend: 0.5, len: j(base.len * 0.8) },
        ],
        mass: [
          zig({ len: j(50, 0.3), w: j(clamp(w * 0.5, 1.2, 2.4)), zper: j(4.5), zamp: j(1.2, 0.15), press: 0.8 }), // fast zigzag scribble
          zig({ len: j(30, 0.3), w: j(1.6, 0.1), zper: j(3), zamp: j(1.1, 0.15), press: 0.95 }), // closer, darker
          { mode: "fixed", angle: theta + Math.PI / 4 + (R() - 0.5) * 0.8, len: j(26, 0.3), w: j(1.4, 0.1), lines: 6, spacing: j(2.6), bend: 0.05, taper: 0.35, soft: 0.3, press: 0.8, jit: 0.05 }, // hatching at any angle
          lead({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 22)), bend: 0.4, press: 0.55, soft: 0.95, taper: 0.3 }), // the stump: a smudge
          lead({ len: j(Math.max(30, w * 4)), w: j(clamp(w + 5, 6, 14)), bend: 0.4, press: 0.9, soft: 0.6 }), // the flat of the lead, pressed: a rich dark
        ],
      };
    },
  },

  // Degas's charcoal and black chalk, from the dancers and jockeys: a searching contour, stated and restated
  // two or three times side by side until it finds the form; open parallel hatching on a diagonal for
  // shade, a little stump, and a few pressed darks (the cap brim, the hoof, the jaw); toned paper left bare.
  degas: {
    key: "degas",
    label: "Charcoal, searching",
    blurb: "charcoal: contours restated until they find the form, open diagonal hatching, pressed darks",
    dark: 0.1,
    rgb: [36, 33, 32],
    paperRGB: [240, 233, 218],
    lift: 0.66,
    quiet: 0.07,
    keepRange: 0.25,
    kind: "stick",
    flatAt: 8,
    mu: 2.4,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (m.flat ? 0.75 : 0.4 + 0.35 * m.soft) * (1 - g),
    habit: [
      { len: 120, w: 2.4, bend: 0.65, curl: 0.016, taper: 0.5, soft: 0.35, press: 0.75, jit: 0.04 },
      { len: 44, w: 1.6, bend: 0.62, curl: 0.03, taper: 0.5, soft: 0.3, press: 0.8, jit: 0.05 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const line = (p) => along({ soft: 0.3, taper: 0.45, jit: 0.03, ...p });
      const slant = -0.85 + (R() - 0.5) * 0.5;
      return {
        edge: [
          line({ len: j(straight > 0.4 ? 130 : 80), w: j(clamp(w * 0.7, 1.3, 3.2)), bend: 0.85, press: 0.85 }), // a contour that follows
          line({ len: j(90), w: j(1.5, 0.1), bend: 0.85, press: 0.75, lines: 2, spacing: j(2.6) }), // stated twice
          line({ len: j(70), w: j(1.3, 0.1), bend: 0.8, press: 0.7, lines: 3, spacing: j(2.2), jit: 0.05 }), // and searched for three times
          line({ len: j(clamp(w, 1.5, 5) * 3 + 8), w: j(clamp(w * 1.3, 2.5, 6)), bend: 0.5, press: 1, taper: 0.35 }), // a pressed dark
          { ...base, w: j(Math.max(1.3, base.w * 0.6)), curl: 0, bend: 0.5, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch(slant, j(34, 0.3), j(clamp(w * 0.5, 1.3, 2.6)), 6, j(4), 0.7, { soft: 0.35, jit: 0.04 }), // open diagonal hatching
          hatch(slant + (R() - 0.5) * 0.3, j(22, 0.3), j(1.6, 0.1), 7, j(2.8), 0.85, { soft: 0.3, jit: 0.04 }), // closer, darker
          line({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 22)), bend: 0.4, press: 0.5, soft: 0.95, taper: 0.3 }), // the stump
          line({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 1.5 + 4, 6, 14)), bend: 0.5, press: 0.85, soft: 0.5, flat: 1 }), // the side of the charcoal
        ],
      };
    },
  },

  // Rubens's pen: brown ink from a quill, fast and full of movement. Contours come in bundles of curving
  // strokes, several at once, as he finds the swing of a body; hatching wraps round a muscle, curving with it;
  // brown wash lays the big shadow; a few dark strokes pin the accents.
  rubens: {
    key: "rubens",
    label: "Pen, in movement",
    blurb: "a quill in brown ink: bundled curving contours, hatching that wraps the muscle, brown wash",
    dark: 0.16,
    rgb: [86, 58, 34],
    paperRGB: [244, 237, 222],
    lift: 0.66,
    quiet: 0.07,
    keepRange: 0.35,
    kind: "reed",
    flatAt: Infinity,
    mu: 2,
    prefer: { wash: 0.8 },
    whiteName: "white heightening",
    whiteRGB: [250, 246, 236],
    tooth: (m, g) => 1 - (0.06 + 0.4 * m.dry) * (1 - g),
    habit: [
      { len: 110, w: 1.8, bend: 0.7, curl: 0.025, taper: 0.65, soft: 0.1, press: 0.9, jit: 0.04, dry: 0.05, nib: 0.8 },
      { len: 40, w: 1.3, bend: 0.65, curl: 0.04, taper: 0.65, soft: 0.1, press: 0.95, jit: 0.05, dry: 0, nib: 0.8 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const pen = (p) => along({ kind: "reed", soft: 0.1, taper: 0.65, jit: 0.04, nib: j(0.8, 0.25), dry: 0, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.3, taper: 0.3, jit: 0.03, dry: 0, ...p });
      return {
        edge: [
          pen({ len: j(straight > 0.4 ? 120 : 80), w: j(clamp(w * 0.6, 1.1, 2.6)), bend: 0.9, press: 0.9, curl: j(0.02, 0.5) }), // a swinging contour
          pen({ len: j(80), w: j(1.2, 0.1), bend: 0.88, press: 0.8, lines: 3, spacing: j(2.4), jit: 0.06 }), // a bundle of curves, finding the swing
          pen({ len: j(clamp(w, 1.5, 4) * 3 + 8), w: j(clamp(w * 1.2, 2, 4)), bend: 0.6, press: 1, taper: 0.5 }), // a pinned dark accent
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 1.5, 4, 12)), bend: 0.7, press: j(0.6) }), // a shadow brushed along the form
          { ...base, w: j(Math.max(1, base.w * 0.6)), curl: 0, bend: 0.6, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch(0, j(26, 0.25), j(clamp(w * 0.4, 0.9, 1.6)), 6, j(2.4), 0.85, { mode: "across", kind: "reed", bend: 0.75, soft: 0.1, nib: 0.8 }), // hatching that wraps the muscle
          hatch(0, j(36, 0.25), j(1, 0.1), 5, j(2.8), 0.8, { mode: "along", kind: "reed", bend: 0.8, soft: 0.1, nib: 0.8 }), // running with the form
          wash({ len: j(Math.max(50, w * 6)), w: j(clamp(2 * w + 10, 12, 30)), bend: 0.4, press: j(0.4) }), // the big brown shadow
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.75), soft: 0.2 }), // a darker wash in the hollows
        ],
      };
    },
  },

  // Millet's conté crayon and black chalk: peasants drawn as weight. Contours are few, firm and simple, often
  // gone over once more where a back bends or a foot plants; forms are massed in stumped tone and parallel
  // strokes; the figure is heavy against a pale ground and the darks sit low.
  millet: {
    key: "millet",
    label: "Conté, weighty",
    blurb: "conté crayon: few firm contours, stumped masses, parallel strokes, figures with weight",
    dark: 0.09,
    rgb: [34, 31, 30],
    paperRGB: [241, 235, 222],
    lift: 0.64,
    quiet: 0.06,
    keepRange: 0.2,
    kind: "stick",
    flatAt: 7,
    mu: 1.8,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (m.flat ? 0.7 : 0.45 + 0.35 * m.soft) * (1 - g),
    habit: [
      { len: 110, w: 3, bend: 0.6, curl: 0.016, taper: 0.4, soft: 0.4, press: 0.8, jit: 0.03 },
      { len: 44, w: 2, bend: 0.6, curl: 0.03, taper: 0.4, soft: 0.35, press: 0.85, jit: 0.04 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const line = (p) => along({ soft: 0.35, taper: 0.35, jit: 0.025, ...p });
      return {
        edge: [
          line({ len: j(straight > 0.4 ? 130 : 90), w: j(clamp(w * 0.8, 1.6, 3.6)), bend: 0.85, press: 0.9 }), // a firm, simple contour
          line({ len: j(80), w: j(2, 0.1), bend: 0.85, press: 0.85, lines: 2, spacing: j(2.8) }), // gone over once more
          line({ len: j(clamp(w, 2, 6) * 3 + 8), w: j(clamp(w * 1.4, 3, 7)), bend: 0.5, press: 1, taper: 0.3 }), // a heavy dark where the weight sits
          { ...base, w: j(Math.max(1.6, base.w * 0.7)), curl: 0, bend: 0.5, len: j(base.len * 0.8) },
        ],
        mass: [
          hatch(theta + Math.PI / 2 + (R() - 0.5) * 0.4, j(30, 0.3), j(clamp(w * 0.5, 1.4, 2.8)), 6, j(3.4), 0.75, { soft: 0.4, jit: 0.03 }), // parallel strokes across the form
          line({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 8, 10, 26)), bend: 0.4, press: 0.55, soft: 0.95, taper: 0.25 }), // stumped tone
          line({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 18)), bend: 0.5, press: 0.85, soft: 0.6, flat: 1 }), // the side of the crayon: a dark mass
          hatch(-0.9 + (R() - 0.5) * 0.4, j(24, 0.3), j(1.6, 0.1), 7, j(2.6), 0.9, { soft: 0.35, jit: 0.03 }), // close diagonal strokes, for the darkest
        ],
      };
    },
  },

  // Gainsborough's black chalk and grey wash on toned paper: the most fluent hand in English drawing. Foliage
  // is a loose looping scribble, the chalk barely leaving the paper; masses are stumped and washed grey; figures
  // and cattle are a few quick light strokes; the darks sit low, under the trees.
  gainsborough: {
    key: "gainsborough",
    label: "Chalk and grey wash",
    blurb: "black chalk on toned paper: looping scribbled foliage, stumped masses, grey wash, quick figures",
    dark: 0.12,
    rgb: [38, 37, 38],
    paperRGB: [236, 230, 216],
    lift: 0.64,
    quiet: 0.06,
    keepRange: 0.3,
    kind: "stick",
    flatAt: 8,
    mu: 1.6,
    prefer: { wash: 0.9 },
    whiteName: "white chalk",
    tooth: (m, g) => (m.kind === "wash" ? 1 - 0.1 * (1 - g) : 1 - (m.flat ? 0.7 : 0.4 + 0.35 * m.soft) * (1 - g)),
    habit: [
      { len: 110, w: 2.2, bend: 0.65, curl: 0.03, taper: 0.5, soft: 0.35, press: 0.75, jit: 0.05 },
      { len: 40, w: 1.6, bend: 0.62, curl: 0.05, taper: 0.5, soft: 0.3, press: 0.8, jit: 0.06 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const chalk = (p) => along({ soft: 0.3, taper: 0.45, jit: 0.04, ...p });
      const loops = (p) => ({ mode: "zig", angle: theta + Math.PI / 2 + (R() - 0.5) * 0.8, bend: 0.3, taper: 0.3, soft: 0.35, jit: 0.08, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.3, taper: 0.3, jit: 0.04, dry: 0, ...p });
      return {
        edge: [
          chalk({ len: j(straight > 0.4 ? 100 : 60), w: j(clamp(w * 0.6, 1.2, 2.8)), bend: 0.85, press: 0.8 }), // a quick light contour
          chalk({ len: j(30), w: j(1.6, 0.1), bend: 0.4, press: 0.85, curl: j(0.15, 0.4) * (R() < 0.5 ? 1 : -1) }), // a loop
          chalk({ len: j(clamp(w, 1.5, 5) * 3 + 8), w: j(clamp(w * 1.3, 2.5, 6)), bend: 0.5, press: 1, taper: 0.35 }), // a dark accent, low
          { ...base, w: j(Math.max(1.2, base.w * 0.6)), curl: 0.02, bend: 0.5, len: j(base.len * 0.8) },
        ],
        mass: [
          loops({ len: j(40, 0.3), w: j(clamp(w * 0.5, 1.3, 2.6)), zper: j(5), zamp: j(1.25, 0.2), press: 0.8 }), // looping foliage scribble
          loops({ len: j(26, 0.3), w: j(1.8, 0.1), zper: j(3.5), zamp: j(1.15, 0.2), press: 0.9 }), // tighter, darker
          chalk({ len: j(Math.max(40, w * 5)), w: j(clamp(2 * w + 6, 8, 22)), bend: 0.4, press: 0.5, soft: 0.95, taper: 0.3 }), // stumped tone
          wash({ len: j(Math.max(50, w * 6)), w: j(clamp(2 * w + 10, 12, 30)), bend: 0.4, press: j(0.4) }), // grey wash
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.75), soft: 0.2 }), // darker wash, under the trees
        ],
      };
    },
  },

  // Kawanabe Kyōsai's brush: sumi on silk or paper, wetter and blacker than Hokusai's. A crow is one loaded
  // stroke laid flat; feathers and fur are dry brush dragged out of the wet; grounds are grey washes over the
  // silk; faces and fingers are quick fine lines; the brush swings fast and leaves its speed in the mark.
  kyosai: {
    key: "kyosai",
    label: "Wet brush",
    blurb: "sumi on silk: loaded black strokes, dry-brush feathers and fur, grey washed grounds, fast fine lines",
    dark: 0.05,
    rgb: [26, 25, 26],
    paperRGB: [238, 232, 218],
    lift: 0.6,
    quiet: 0.07,
    keepRange: 0.35,
    kind: "brush",
    flatAt: Infinity,
    mu: 1.6,
    prefer: { wash: 1 },
    whiteName: "white gofun",
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.05 + 0.75 * m.dry) * (1 - g)),
    habit: [
      { len: 120, w: 3, bend: 0.65, curl: 0.02, taper: 0.8, soft: 0.08, press: 0.95, jit: 0.03, dry: 0.1 },
      { len: 44, w: 1.6, bend: 0.62, curl: 0.04, taper: 0.75, soft: 0.08, press: 1, jit: 0.04, dry: 0 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.08, taper: 0.75, jit: 0.03, dry: 0, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.25, taper: 0.3, jit: 0.03, dry: 0, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 120 : 80), w: j(clamp(w, 1.6, 5)), bend: 0.85, press: 0.95 }), // a fast swinging stroke
          brush({ len: j(90), w: j(1, 0.1), bend: 0.75, press: 0.9, taper: 0.9 }), // a fine line, for a face or a claw
          brush({ len: j(60), w: j(clamp(w * 1.5, 3, 8)), bend: 0.5, press: 0.9, dry: 0.75, taper: 0.6 }), // dry brush dragged out: feather, fur
          brush({ len: j(clamp(w, 2, 7) * 3 + 10), w: j(clamp(w * 1.8, 4, 11)), bend: 0.45, press: 1, taper: 0.55 }), // a loaded black stroke
          { ...base, w: j(Math.max(1.2, base.w * 0.6)), curl: 0, bend: 0.6, len: j(base.len * 0.85), dry: 0 },
        ],
        mass: [
          brush({ len: j(Math.max(40, w * 5)), w: j(clamp(2.5 * w + 8, 10, 28)), bend: 0.45, press: 1, taper: 0.4 }), // a black mass laid flat: a crow's body
          brush({ len: j(70), w: j(clamp(w * 2, 5, 14)), bend: 0.35, press: 0.85, dry: 0.85, taper: 0.5, lines: 3, spacing: j(4) }), // dry streaks: fur, rock, grass
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(2.5 * w + 12, 14, 40)), bend: 0.3, press: j(0.35) }), // a grey wash over the silk
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.65), soft: 0.2 }), // a darker wash
          brush({ len: j(24, 0.3), w: j(1.4, 0.1), bend: 0.5, press: 0.95, taper: 0.85, lines: 4, spacing: j(3) }), // a spray of grass or needles
        ],
      };
    },
  },

  // Ike no Taiga's brush: Japanese literati (nanga) painting, loose and playful. Contours wobble and break;
  // rock and hill are built from soft rounded dots and short texture strokes; pale washes float; foliage is
  // clusters of dots and dashes; now and then a finger or a nail instead of a brush, smeared and blunt.
  taiga: {
    key: "taiga",
    label: "Literati brush",
    blurb: "a loose literati brush: wobbling contours, soft dots for rock and leaf, pale floating washes",
    dark: 0.1,
    rgb: [34, 33, 32],
    paperRGB: [240, 234, 220],
    lift: 0.64,
    quiet: 0.07,
    keepRange: 0.4,
    kind: "brush",
    flatAt: Infinity,
    mu: 1.8,
    prefer: { wash: 1 },
    whiteName: "the paper",
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.06 + 0.7 * m.dry) * (1 - g)),
    habit: [
      { len: 100, w: 2, bend: 0.6, curl: 0.04, taper: 0.55, soft: 0.15, press: 0.85, jit: 0.07, dry: 0.15 },
      { len: 38, w: 1.5, bend: 0.6, curl: 0.06, taper: 0.55, soft: 0.15, press: 0.9, jit: 0.08, dry: 0.1 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.15, taper: 0.55, jit: 0.07, dry: 0.1, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.35, taper: 0.3, jit: 0.04, dry: 0, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 100 : 60), w: j(clamp(w * 0.8, 1.3, 3.5)), bend: 0.75, press: 0.85, curl: j(0.04, 0.5) }), // a wobbling contour
          brush({ len: j(30), w: j(clamp(w, 1.6, 4)), bend: 0.4, press: 0.9, dry: 0.5 }), // a broken, dry stroke
          brush({ len: j(50), w: j(clamp(w * 1.8, 4, 9)), bend: 0.4, press: 0.75, soft: 0.5, taper: 0.2 }), // a finger's smear
          { ...base, w: j(Math.max(1.2, base.w * 0.7)), bend: 0.5, len: j(base.len * 0.7) },
        ],
        mass: [
          along({ kind: "dots", len: j(40), w: j(clamp(w + 6, 8, 18)), bend: 0.4, press: 0.95, soft: 0.25, dot: j(2.2, 0.3), gap: j(4, 0.3), jit: 0.3 }), // soft rounded dots: moss, leaves
          brush({ len: j(16, 0.3), w: j(1.8, 0.15), bend: 0.4, press: 0.8, dry: 0.5, taper: 0.4, lines: 4, spacing: j(3.5) }), // short texture strokes
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(2.5 * w + 12, 14, 40)), bend: 0.3, press: j(0.3) }), // a pale floating wash
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.6) }), // a darker wash
          brush({ len: j(22, 0.3), w: j(2.4, 0.15), bend: 0.5, press: 0.9, taper: 0.5, lines: 3, spacing: j(4) }), // a cluster of leaf dashes
        ],
      };
    },
  },

  // Shen Zhou's brush: the Wu school's founder, sober and steady. A mild even line for roofs, figures and
  // banks; hills built from rounded "hemp-fibre" texture strokes, long and soft, laid along the slope; trees
  // as dotted clusters and forked dark trunks; pale washes, and a few dark dots of moss on the ridges.
  shenzhou: {
    key: "shenzhou",
    label: "Steady brush",
    blurb: "a steady literati brush: even lines, soft hemp-fibre strokes on hills, dotted trees, moss dots",
    dark: 0.1,
    rgb: [36, 35, 34],
    paperRGB: [241, 235, 221],
    lift: 0.64,
    quiet: 0.05,
    keepRange: 0.3,
    kind: "brush",
    flatAt: Infinity,
    mu: 2.2,
    prefer: { wash: 0.9 },
    whiteName: "the paper",
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.06 + 0.65 * m.dry) * (1 - g)),
    habit: [
      { len: 100, w: 1.6, bend: 0.65, curl: 0.02, taper: 0.5, soft: 0.12, press: 0.85, jit: 0.03, dry: 0.15 },
      { len: 36, w: 1.2, bend: 0.62, curl: 0.04, taper: 0.5, soft: 0.12, press: 0.9, jit: 0.04, dry: 0.1 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.12, taper: 0.5, jit: 0.03, dry: 0.1, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.3, taper: 0.3, jit: 0.03, dry: 0, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 110 : 70), w: j(clamp(w * 0.6, 1, 2.6)), bend: 0.8, press: 0.85 }), // a mild even line
          brush({ len: j(60), w: j(1.3, 0.1), bend: 0.85, press: 0.75, dry: 0.4, lines: 3, spacing: j(3) }), // hemp-fibre strokes along a slope
          brush({ len: j(clamp(w, 1.5, 4) * 3 + 8), w: j(clamp(w * 1.3, 2, 5)), bend: 0.5, press: 1, taper: 0.4 }), // a dark trunk, a forked branch
          { ...base, w: j(Math.max(1, base.w * 0.6)), bend: 0.6, len: j(base.len * 0.8) },
        ],
        mass: [
          brush({ len: j(40), w: j(1.4, 0.1), bend: 0.8, press: 0.7, dry: 0.5, lines: 5, spacing: j(3), taper: 0.4 }), // rounded texture strokes on a hill
          along({ kind: "dots", len: j(36), w: j(clamp(w + 5, 7, 16)), bend: 0.4, press: 0.95, soft: 0.2, dot: j(1.8, 0.3), gap: j(3.6, 0.3), jit: 0.25 }), // dotted foliage, moss on a ridge
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(2 * w + 10, 12, 32)), bend: 0.3, press: j(0.3) }), // a pale wash
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.6) }), // a darker wash in the hollows
          brush({ len: j(20, 0.3), w: j(1.8, 0.15), bend: 0.5, press: 0.9, taper: 0.5, lines: 4, spacing: j(3.5) }), // a cluster of leaves
        ],
      };
    },
  },

  // Hakuin Ekaku's brush: Zen ink, blunt and enormous. A few massive strokes from a loaded brush, the hair
  // splitting at the end into dry flying white; a Daruma is one swinging outline and two black eyes; the
  // calligraphy is the same stroke, written. Nothing refined: weight, speed and humour.
  hakuin: {
    key: "hakuin",
    label: "Zen brush",
    blurb: "a huge loaded brush: massive swinging strokes that split into flying white, blunt and heavy",
    dark: 0.05,
    rgb: [24, 23, 24],
    paperRGB: [238, 230, 212],
    lift: 0.6,
    quiet: 0.07,
    keepRange: 0.3,
    kind: "brush",
    flatAt: Infinity,
    mu: 1.6,
    prefer: { wash: 0.8 },
    whiteName: "the paper",
    tooth: (m, g) => 1 - (0.05 + 0.8 * m.dry) * (1 - g),
    habit: [
      { len: 130, w: 5, bend: 0.65, curl: 0.03, taper: 0.45, soft: 0.1, press: 1, jit: 0.04, dry: 0.3 },
      { len: 50, w: 3, bend: 0.6, curl: 0.05, taper: 0.5, soft: 0.1, press: 1, jit: 0.05, dry: 0.15 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.1, taper: 0.45, jit: 0.04, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 140 : 100), w: j(clamp(w * 1.4, 3, 10)), bend: 0.85, press: 1, dry: 0.25 }), // a massive swinging stroke
          brush({ len: j(90), w: j(clamp(w * 1.6, 4, 12)), bend: 0.6, press: 0.95, dry: 0.8, taper: 0.6 }), // the brush running dry: flying white
          brush({ len: j(40), w: j(clamp(w, 2, 5)), bend: 0.5, press: 1, dry: 0.1, taper: 0.7 }), // a smaller stroke: an eye, a mouth
          brush({ len: j(70), w: j(1.6, 0.1), bend: 0.75, press: 0.85, dry: 0.2, taper: 0.8 }), // a thin running line of script
          { ...base, w: j(clamp(base.w, 2, 8)), bend: 0.6, len: j(base.len * 0.85) },
        ],
        mass: [
          brush({ len: j(Math.max(40, w * 5)), w: j(clamp(2.5 * w + 8, 10, 30)), bend: 0.45, press: 1, taper: 0.35, dry: 0.15 }), // a black mass
          brush({ len: j(70), w: j(clamp(w * 2, 6, 18)), bend: 0.4, press: 0.9, dry: 0.85, taper: 0.5 }), // a dry dragged stroke
          along({ kind: "wash", len: j(Math.max(50, w * 6)), w: j(clamp(2 * w + 10, 12, 32)), bend: 0.35, taper: 0.3, soft: 0.25, press: j(0.4), jit: 0.03, dry: 0 }), // a grey wash
        ],
      };
    },
  },

  // Yosa Buson's brush: the haiku poet's painting (haiga), light and quick. A soft, slightly trembling line,
  // often pale; figures in a few loose strokes with a wash laid inside; foliage of soft dots and short
  // strokes; snow and mist left as paper; grey washes that bleed softly at the edge.
  buson: {
    key: "buson",
    label: "Haiga brush",
    blurb: "a light haiga brush: soft trembling lines, loose figures with washes inside, soft dots, pale mist",
    dark: 0.14,
    rgb: [42, 40, 38],
    paperRGB: [240, 234, 220],
    lift: 0.68,
    quiet: 0.06,
    keepRange: 0.4,
    kind: "brush",
    flatAt: Infinity,
    mu: 1.8,
    prefer: { wash: 1.1 },
    whiteName: "the paper",
    tooth: (m, g) => (m.kind === "dots" ? 1 : 1 - (0.06 + 0.6 * m.dry) * (1 - g)),
    habit: [
      { len: 100, w: 1.7, bend: 0.65, curl: 0.03, taper: 0.6, soft: 0.18, press: 0.8, jit: 0.06, dry: 0.1 },
      { len: 36, w: 1.3, bend: 0.62, curl: 0.05, taper: 0.6, soft: 0.18, press: 0.85, jit: 0.07, dry: 0.05 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const brush = (p) => along({ kind: "brush", soft: 0.18, taper: 0.6, jit: 0.06, dry: 0.05, ...p });
      const wash = (p) => along({ kind: "wash", soft: 0.45, taper: 0.3, jit: 0.04, dry: 0, ...p });
      return {
        edge: [
          brush({ len: j(straight > 0.4 ? 100 : 70), w: j(clamp(w * 0.7, 1.1, 3)), bend: 0.8, press: 0.8 }), // a soft trembling line
          brush({ len: j(40), w: j(clamp(w * 1.2, 2, 5)), bend: 0.5, press: 0.95, taper: 0.7 }), // a loose, loaded stroke: a sleeve, a rock
          brush({ len: j(60), w: j(1.1, 0.1), bend: 0.75, press: 0.7, taper: 0.8 }), // a fine pale line
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 1.5, 4, 12)), bend: 0.6, press: j(0.6) }), // a wash laid inside a form
          { ...base, w: j(Math.max(1.1, base.w * 0.7)), bend: 0.6, len: j(base.len * 0.8) },
        ],
        mass: [
          along({ kind: "dots", len: j(40), w: j(clamp(w + 6, 8, 18)), bend: 0.4, press: 0.9, soft: 0.3, dot: j(1.9, 0.3), gap: j(4, 0.3), jit: 0.3 }), // soft dots of foliage
          wash({ len: j(Math.max(60, w * 7)), w: j(clamp(2.5 * w + 12, 14, 40)), bend: 0.3, press: j(0.3) }), // a pale wash that bleeds at the edge
          wash({ len: j(Math.max(30, w * 4)), w: j(clamp(1.5 * w + 6, 8, 20)), bend: 0.5, press: j(0.65) }), // a darker wash
          brush({ len: j(20, 0.3), w: j(2, 0.15), bend: 0.5, press: 0.85, taper: 0.6, lines: 3, spacing: j(4) }), // short leaf strokes
        ],
      };
    },
  },

  // Kollwitz's charcoal and lithographic crayon on laid paper: the heaviest hand in the library. Contours are
  // stated with force and restated; tone is laid with the side of the stick in broad strokes that run on a
  // diagonal, or rubbed into a dark mass; lights are wiped paper, and the darks go black.
  kollwitz: {
    key: "kollwitz",
    label: "Charcoal and crayon",
    blurb: "charcoal and litho crayon: forceful restated contours, broad diagonal strokes, rubbed darks",
    dark: 0.06,
    rgb: [30, 28, 27],
    paperRGB: [240, 236, 226],
    lift: 0.6,
    quiet: 0.08,
    kind: "stick",
    flatAt: 8,
    mu: 3,
    whiteName: "white chalk",
    tooth: (m, g) => 1 - (m.flat ? 0.75 : 0.35 + 0.35 * m.soft) * (1 - g),
    habit: [
      { len: 120, w: 5, bend: 0.6, curl: 0.016, taper: 0.5, soft: 0.45, press: 0.7, jit: 0.05 },
      { len: 48, w: 3, bend: 0.6, curl: 0.03, taper: 0.5, soft: 0.4, press: 0.75, jit: 0.06 },
    ],
    proposals({ w, straight, theta, base, j, clamp, R }) {
      const slant = -0.85 + (R() - 0.5) * 0.7; // her strokes run on a rising diagonal, loosely
      const stroke = (p) => along({ soft: 0.35, taper: 0.4, jit: 0.03, ...p });
      const side = (p) => ({ mode: "fixed", angle: slant, bend: 0.1, taper: 0.45, soft: 0.45, jit: 0.04, ...p });
      return {
        edge: [
          stroke({ len: j(straight > 0.4 ? 140 : 80), w: j(clamp(w, 2, 6)), bend: 0.75, press: 0.9 }), // a contour stated with force
          stroke({ len: j(90), w: j(2.4, 0.1), bend: 0.8, press: 0.8, lines: 2, spacing: j(3.5) }), // and stated again
          stroke({ len: j(150), w: j(clamp(w * 0.8, 2, 5)), bend: 0.2, press: 0.85, taper: 0.75, jit: 0.02 }), // a fast slashing stroke
          stroke({ len: j(clamp(w, 2, 7) * 3 + 10), w: j(clamp(w * 1.4, 3, 9)), bend: 0.4, press: 1, soft: 0.3, taper: 0.3 }), // a black accent
          { ...base, w: j(clamp(base.w * 0.8, 2, 6)), curl: 0, bend: 0.4, len: j(base.len * 0.8) },
        ],
        mass: [
          side({ len: j(60, 0.3), w: j(clamp(w * 0.6, 2, 4)), lines: 6, spacing: j(5), press: 0.8 }), // broad diagonal strokes
          side({ len: j(40, 0.3), w: j(2.4, 0.1), lines: 8, spacing: j(3.5), press: 0.9, angle: slant + (R() - 0.5) * 0.4 }), // closer, darker
          stroke({ len: j(Math.max(50, w * 6)), w: j(clamp(2 * w + 8, 10, 28)), bend: 0.4, press: 0.55, soft: 0.95 }), // the side of the stick
          stroke({ len: j(Math.max(40, w * 4)), w: j(clamp(2 * w + 4, 8, 20)), bend: 0.5, press: 0.95, soft: 0.8 }), // a rubbed black mass
          { mode: "across", len: j(40, 0.3), w: j(2.2, 0.1), lines: 5, spacing: j(4), bend: 0.5, taper: 0.4, soft: 0.4, press: 0.8, jit: 0.04 }, // strokes across the form
        ],
      };
    },
  },
};

// the live medium: the engine and the page both read it
export const M = {};

export function setMedium(key = "charcoal", white = false) {
  const md = MEDIA[key] || MEDIA.charcoal;
  for (const k of Object.keys(M)) delete M[k];
  Object.assign(M, md, { white: !!white, whiteV: WHITE, whiteRGB: md.whiteRGB || [255, 254, 250], paperRGB: md.paperRGB || [247, 245, 240] });
  return M;
}
setMedium();

export const inkOf = (dark) => (dark ? M.dark : M.white ? WHITE : PAPER);

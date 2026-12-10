// Media for the Hands engine that are made here, not in ../hands: registered into the engine copy's own table
// (learned/engine/media.mjs, which tools/sync_hands.sh refreshes) when this module is imported, so the copy stays
// as synced. Import it before setMedium() wherever a hand file may name one of these.
//
// homer: watercolour as Winslow Homer laid it in his mature sheets (1880-1904): transparent washes laid broad and
// wet (skies, seas, hills), dark washes dropped wet into wet for trees and rocks, dry brush dragged across rough
// paper so the paper sparkles through (light on water), crisp brushed edges and small loaded accents for hulls,
// figures and fish, and the paper left as the light. Proposals are what a place could suggest learning; which
// are kept is the teaching's business (tools/teach_hand.mjs). Written from looking at the corpus in
// corpus/homer-watercolour, not measured from it.
import { MEDIA } from '../learned/engine/media.mjs';

const along = (p) => ({ mode: 'along', ...p });

MEDIA.homer ??= {
  key: 'homer',
  label: 'Watercolour, brush and wash',
  blurb: 'transparent washes laid broad and wet, dark wet-into-wet, dry brush dragged across rough paper, crisp brushed edges; the paper is the light',
  dark: 0.12,
  rgb: [44, 56, 70],
  paperRGB: [248, 245, 236],
  lift: 0.7,
  quiet: 0.06,
  keepRange: 0.4,
  kind: 'brush',
  flatAt: Infinity,
  mu: 1.6,                      // a painting more than a line drawing: edges cost less than in a brush-line medium
  prefer: { wash: 1.3 },
  whiteName: 'the paper',
  whiteRGB: [252, 250, 244],
  // a wash floats over the tooth; a dry brush skips across it
  tooth: (m, g) => (m.kind === 'wash' ? 1 - 0.12 * (1 - g) : 1 - (0.05 + 0.75 * m.dry) * (1 - g)),
  habit: [
    { kind: 'wash', len: 90, w: 18, bend: 0.4, curl: 0, taper: 0.3, soft: 0.3, press: 0.45, jit: 0.03, dry: 0 },
    { len: 60, w: 3.5, bend: 0.6, curl: 0.02, taper: 0.6, soft: 0.15, press: 0.85, jit: 0.03, dry: 0 },
  ],
  proposals({ w, straight, theta, base, j, clamp, R }) {
    const brush = (p) => along({ kind: 'brush', soft: 0.15, taper: 0.6, jit: 0.03, dry: 0, ...p });
    const wash = (p) => along({ kind: 'wash', soft: 0.3, taper: 0.3, jit: 0.03, dry: 0, ...p });
    return {
      edge: [
        brush({ len: j(straight > 0.4 ? 110 : 70), w: j(clamp(w * 0.9, 2, 6)), bend: 0.8, press: 0.85 }), // a brushed edge: a hull, a shoulder, a horizon
        brush({ len: j(clamp(w, 2, 6) * 3 + 10), w: j(clamp(w * 1.3, 2.5, 7)), bend: 0.4, press: 1, taper: 0.45 }), // a small loaded accent
        brush({ len: j(70), w: j(clamp(w * 1.5, 4, 10)), bend: 0.5, press: 0.7, dry: 0.75, taper: 0.4 }), // dry brush dragged along: light on water
        wash({ len: j(Math.max(30, w * 4)), w: j(clamp(w * 1.4, 5, 14)), bend: 0.7, press: j(0.75), soft: 0.2 }), // a shadow washed along an edge
        { ...base, w: j(Math.max(1.5, base.w * 0.7)), curl: 0, bend: 0.6, len: j(base.len * 0.8) },
      ],
      mass: [
        wash({ len: j(Math.max(70, w * 7)), w: j(clamp(2 * w + 12, 14, 34)), bend: 0.3, press: j(0.35) }), // a broad pale wash: sky, sea
        wash({ len: j(Math.max(40, w * 5)), w: j(clamp(1.5 * w + 6, 8, 22)), bend: 0.45, press: j(0.6) }), // the middle wash
        wash({ len: j(Math.max(26, w * 3)), w: j(clamp(w + 5, 6, 16)), bend: 0.5, press: j(0.9), soft: 0.45 }), // dark dropped in wet: trees, rocks
        brush({ len: j(60), w: j(clamp(w * 1.4, 4, 10)), bend: 0.4, press: 0.75, dry: 0.8, taper: 0.5, lines: 3, spacing: j(3) }), // dry brush across a mass
      ],
    };
  },
};

export const LOCAL_MEDIA = ['homer'];

// homeredge: the same watercolour, with the edge priced as in a brush-line medium (mu 2.4, as Hokusai's) and no
// preference for washes, so a teaching keeps the marks that answer edges as readily as those that fill masses.
// For comparing with a hand taught under 'homer' (same proposals, same paper, same pigment).
MEDIA.homeredge ??= { ...MEDIA.homer, key: 'homeredge', label: 'Watercolour, edges priced as line', mu: 2.4, prefer: {} };
LOCAL_MEDIA.push('homeredge');

// Palette-knife pilot: a designed search space, NOT marks measured from photographs.
// The teacher retains candidates only after trials through media/knife.js.
// `knife` uses the engine's flat opaque approximation for placement; the blade
// renderer supplies the final edges, pickup, height and end beads.
const blade = p => ({ kind: 'knife', mode: 'along', curl: 0, taper: 0.08,
  soft: 0.08, jit: 0.01, dry: 0, lines: 1, ...p });
MEDIA.paletteknife ??= {
  key: 'paletteknife', label: 'Palette knife, opaque facets and pulls',
  blurb: 'Short facets, broad spreads and narrow blade pulls; learned through the knife renderer.',
  dark: 0.12, rgb: [55, 50, 43], paperRGB: [248, 245, 236],
  lift: 0.7, quiet: 0.06, keepRange: 0.4, kind: 'knife', flatAt: 0,
  mu: 1.6, prefer: {}, whiteName: 'white paint', whiteRGB: [252, 250, 244],
  tooth: () => 1,
  habit: [blade({len: 45, w: 16, bend: 0.18, press: 0.8}),
          blade({len: 28, w: 4, bend: 0.5, press: 0.75})],
  proposals({w, straight, j, clamp}) {
    return {
      edge: [
        blade({len: j(straight > 0.4 ? 65 : 28), w: j(clamp(w * 0.5, 1.5, 5)), bend: 0.65, press: 0.8}),
        blade({len: j(18), w: j(clamp(w, 4, 12)), bend: 0.2, press: 0.95}),
        blade({len: j(40), w: j(clamp(w * 1.2, 6, 16)), bend: 0.5, press: 0.55}),
        blade({len: j(12), w: j(clamp(w * 1.6, 7, 20)), bend: 0.1, press: 0.85}),
      ],
      mass: [
        blade({len: j(55), w: j(clamp(w * 2 + 8, 18, 38)), bend: 0.12, press: 0.85}),
        blade({len: j(14), w: j(clamp(w + 10, 12, 30)), bend: 0.08, press: 0.95}),
        blade({len: j(30), w: j(clamp(w + 4, 8, 20)), bend: 0.35, press: 0.65}),
        blade({len: j(80), w: j(clamp(w, 5, 14)), bend: 0.2, press: 0.9}),
      ],
    };
  },
};
LOCAL_MEDIA.push('paletteknife');

// Finer search space for the second knife hand. Keep the pilot unchanged for
// controlled comparisons. Tiny pulls must compete alongside broad coverage marks.
MEDIA.paletteknife_detail ??= {
  ...MEDIA.paletteknife, key:'paletteknife_detail', label:'Palette knife, fine edges and coverage', mu:2.4,
  habit:[blade({len:40,w:18,bend:0.15,press:0.85}), blade({len:18,w:4,bend:0.5,press:0.8}),
         blade({len:6,w:1.8,bend:0.65,press:0.85,taper:0.25})],
  proposals({w,j,clamp}) {
    return {
      edge:[
        blade({len:j(5),w:j(1.3),bend:0.75,press:0.9,taper:0.25}),
        blade({len:j(12),w:j(clamp(w*.3,1.5,3.2)),bend:0.7,press:0.85,taper:0.2}),
        blade({len:j(22),w:j(clamp(w*.45,2,5)),bend:0.55,press:0.75,taper:0.2}),
        blade({len:j(8),w:j(clamp(w*.6,3,7)),bend:0.25,press:0.9,taper:0.15}),
        blade({len:j(38),w:j(clamp(w*.5,2,6)),bend:0.4,press:0.85,taper:0.15}),
      ],
      mass:[
        blade({len:j(48),w:j(clamp(w+8,12,26)),bend:0.15,press:0.85}),
        blade({len:j(24),w:j(clamp(w+3,6,14)),bend:0.3,press:0.8,taper:0.2}),
        blade({len:j(10),w:j(clamp(w*.5,2.5,6)),bend:0.35,press:0.85,taper:0.2}),
        blade({len:j(6),w:j(clamp(w*.3,1.5,3)),bend:0.6,press:0.95,taper:0.3}),
        blade({len:j(65),w:j(clamp(w,5,12)),bend:0.2,press:0.85}),
      ],
    };
  },
};
LOCAL_MEDIA.push('paletteknife_detail');

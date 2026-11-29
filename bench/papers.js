// Procedural papers: a height field (0 valley .. 1 peak) and a ground colour.
// Dry media catch only the peaks; pressure and layers of material reach further down.
// Written for this bench; the idea of a fixed sheet that every stroke is cut by follows
// p5.brush (MIT) and PigmentLab (MIT) in spirit, with no code taken from either.

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Smooth value noise at a cell size (px).
function valueNoise(w, h, cell, seed) {
  const out = new Float32Array(w * h);
  const s = t => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const gy = y / cell, iy = Math.floor(gy), fy = s(gy - iy);
    for (let x = 0; x < w; x++) {
      const gx = x / cell, ix = Math.floor(gx), fx = s(gx - ix);
      const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
      out[y * w + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  }
  return out;
}

function fbm(w, h, cells, weights, seed) {
  const out = new Float32Array(w * h);
  let tot = 0;
  cells.forEach((c, i) => {
    const n = valueNoise(w, h, c, seed + i * 17);
    for (let k = 0; k < out.length; k++) out[k] += n[k] * weights[i];
    tot += weights[i];
  });
  for (let k = 0; k < out.length; k++) out[k] /= tot;
  return out;
}

function normalise(a) {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const r = hi - lo || 1;
  for (let k = 0; k < a.length; k++) a[k] = (a[k] - lo) / r;
  return a;
}

const makers = {
  // Fine drawing paper: an even, fine tooth.
  drawing(w, h, seed) {
    return normalise(fbm(w, h, [1.6, 3.2, 9], [0.55, 0.35, 0.1], seed));
  },
  // Laid charcoal paper (Ingres type): close horizontal laid lines, chain lines every ~70 px.
  laid(w, h, seed) {
    const n = fbm(w, h, [1.8, 6, 24], [0.4, 0.35, 0.25], seed);
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const wob = Math.sin(y * 0.031 + seed) * 2;
      for (let x = 0; x < w; x++) {
        const k = y * w + x;
        const laid = 0.5 + 0.5 * Math.sin((y + n[k] * 1.5) * Math.PI * 2 / 4.2);
        const cx = ((x + wob) % 72 + 72) % 72;
        const chain = Math.exp(-((cx - 36) ** 2) / 6);
        out[k] = 0.24 * laid + 0.62 * n[k] + 0.1 * chain;           // laid lines are felt, not ruled
      }
    }
    return normalise(out);
  },
  // Pastel paper (honeycomb tooth): raised cell walls round shallow pits.
  honeycomb(w, h, seed) {
    const n = fbm(w, h, [2, 8], [0.6, 0.4], seed);
    const out = new Float32Array(w * h);
    const R = 4.2, sx = R * Math.sqrt(3), sy = R * 1.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = y * w + x;
        const jx = x + (n[k] - 0.5) * 6, jy = y + (n[(k * 31) % n.length] - 0.5) * 6;
        const row = Math.round(jy / sy);
        let best = 1e9;
        for (let dr = -1; dr <= 1; dr++) {
          const r = row + dr, off = (r & 1) ? sx / 2 : 0;
          const col = Math.round((jx - off) / sx);
          for (let dc = -1; dc <= 1; dc++) {
            const cx = (col + dc) * sx + off, cy = r * sy;
            const d = (jx - cx) ** 2 + (jy - cy) ** 2;
            if (d < best) best = d;
          }
        }
        out[k] = Math.min(1, Math.sqrt(best) / R) * 0.75 + n[k] * 0.25;
      }
    }
    return normalise(out);
  },
  // Smooth bristol: almost no tooth.
  bristol(w, h, seed) {
    const n = fbm(w, h, [2, 12], [0.5, 0.5], seed);
    for (let k = 0; k < n.length; k++) n[k] = 0.75 + 0.25 * n[k];
    return n;
  },
  // Plain-weave canvas.
  canvas(w, h, seed) {
    const n = fbm(w, h, [1.5, 7], [0.6, 0.4], seed);
    const out = new Float32Array(w * h), P = 5.5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const u = Math.sin(x * Math.PI * 2 / P), v = Math.sin(y * Math.PI * 2 / P);
      const over = ((Math.floor(x / P) + Math.floor(y / P)) & 1) ? Math.abs(u) : Math.abs(v);
      out[k] = 0.7 * over + 0.3 * n[k];
    }
    return normalise(out);
  },
};

export const PAPERS = {
  drawing:   { name: 'Drawing paper',  kind: 'drawing',   ground: '#f6f3ec', note: 'fine, even tooth (pencil)' },
  laid:      { name: 'Laid charcoal',  kind: 'laid',      ground: '#efe9dc', note: 'laid lines and chain lines (charcoal)' },
  honeycomb: { name: 'Pastel paper',   kind: 'honeycomb', ground: '#cdbb98', note: 'honeycomb tooth on a toned sheet (pastel)' },
  toned:     { name: 'Toned wove',     kind: 'drawing',   ground: '#cdbb98', note: 'an even fine tooth on the same toned sheet (stick pastel)' },
  bristol:   { name: 'Bristol',        kind: 'bristol',   ground: '#fbfaf7', note: 'smooth (pen, ballpoint)' },
  canvas:    { name: 'Canvas',         kind: 'canvas',    ground: '#efe8da', note: 'plain weave' },
};

const cache = new Map();
export function paper(id, w, h, seed = 3) {
  const key = `${id}:${w}x${h}:${seed}`;
  if (!cache.has(key)) cache.set(key, { ...PAPERS[id], id, w, h, height: makers[PAPERS[id].kind](w, h, seed) });
  return cache.get(key);
}

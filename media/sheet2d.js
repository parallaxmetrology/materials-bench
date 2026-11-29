// Shared plumbing for the media drawn on the CPU: a canvas, an image buffer, a dirty rect,
// redraw once per frame, and a stroke walker that turns points into evenly spaced dabs.

import { clamp } from '../bench/core.js';

export class Sheet2D {
  constructor(host, w, h) {
    this.w = w; this.h = h;
    this.el = document.createElement('canvas');
    this.el.width = w; this.el.height = h;
    this.el.style.width = w + 'px'; this.el.style.height = h + 'px';
    host.appendChild(this.el);
    this.g = this.el.getContext('2d', { willReadFrequently: true });
    this.img = this.g.createImageData(w, h);
    this.px = this.img.data;
    this.dirty = null;
    this.raf = 0;
    this.pending = Promise.resolve();
  }
  mark(x0, y0, x1, y1) {
    x0 = clamp(Math.floor(x0), 0, this.w - 1); y0 = clamp(Math.floor(y0), 0, this.h - 1);
    x1 = clamp(Math.ceil(x1), 0, this.w - 1); y1 = clamp(Math.ceil(y1), 0, this.h - 1);
    const d = this.dirty;
    this.dirty = d ? [Math.min(d[0], x0), Math.min(d[1], y0), Math.max(d[2], x1), Math.max(d[3], y1)] : [x0, y0, x1, y1];
    if (!this.raf) this.raf = requestAnimationFrame(() => this.flush());
  }
  markAll() { this.mark(0, 0, this.w - 1, this.h - 1); }
  flush() {
    this.raf = 0;
    const d = this.dirty; if (!d) return;
    this.dirty = null;
    this.shade(d[0], d[1], d[2], d[3]);       // the medium writes this.px inside the rect
    this.g.putImageData(this.img, 0, 0, d[0], d[1], d[2] - d[0] + 1, d[3] - d[1] + 1);
  }
  snapshot() {
    this.flush();
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    c.getContext('2d').drawImage(this.el, 0, 0);
    return c;
  }
  async settle() { this.flush(); return { ms: 0, atRest: true }; }
  destroy() { cancelAnimationFrame(this.raf); this.el.remove(); }
}

// Walks a stroke and emits dabs every `spacing(r)` pixels, with pressure, direction and the
// distance travelled. Pressure is lightly smoothed so a mouse's steps don't show.
export class Walker {
  constructor(onDab, spacing) {
    this.onDab = onDab; this.spacing = spacing;
  }
  begin(pt) {
    this.last = { ...pt }; this.p = pt.p; this.carry = 0; this.dist = 0;
    this.dx = 1; this.dy = 0; this.t = pt.t; this.dwell = 0;
    this.onDab({ x: pt.x, y: pt.y, p: pt.p, dx: 1, dy: 0, dist: 0, first: true, dwell: 0 });
  }
  move(pt) {
    const a = this.last;
    const ddx = pt.x - a.x, ddy = pt.y - a.y, len = Math.hypot(ddx, ddy);
    const dt = Math.max(0, pt.t - this.t); this.t = pt.t;
    if (len < 0.25) { this.dwell += dt; this.last = { ...pt }; this.onDwell?.(pt, dt, this.dwell); return; }
    this.dx = ddx / len; this.dy = ddy / len;
    const p0 = this.p;
    let pos = 0, need = Math.max(0.2, this.spacing(p0) - this.carry);
    while (pos + need <= len) {
      pos += need;
      const u = pos / len, p = p0 + (pt.p - p0) * u;
      this.dist += need;
      this.onDab({ x: a.x + ddx * u, y: a.y + ddy * u, p, dx: this.dx, dy: this.dy, dist: this.dist, dwell: this.dwell });
      this.dwell = 0; this.carry = 0;
      need = Math.max(0.2, this.spacing(p));
    }
    this.carry += len - pos;
    this.p = pt.p;
    this.last = { ...pt };
  }
}

export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

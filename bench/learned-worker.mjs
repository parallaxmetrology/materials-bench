// Draws one picture with one learned hand, off the page, exactly as the Hand Studio's worker does
// (hands/studio/draw-worker.mjs), from the bench's copy of the Hands engine (learned/engine). It sends
// every stroke the hand lays: [mark id, darkness, points (x, y, ...), pressure]. The page then replays
// those strokes through whichever bench medium is open.
import { look, Drawing, Hand, mark } from "../learned/engine/engine.mjs";
import { setMedium } from "../learned/engine/media.mjs";
import "./engine-media.mjs";   // media made here (homer)
import { ColourDrawing, lookColour } from "./colour-hand.mjs";

// Messages: {file, px, W, H, opts} starts a drawing; {type: "sheet", px} answers a sync (the medium's sheet).
let answer = null;
self.onmessage = (e) => {
  if (e.data.type === "sheet") { answer?.(e.data.px); answer = null; return; }
  draw(e.data);
};

async function draw({ file, px, W, H, opts }) {
  setMedium(file.medium, false);
  const hand = new Hand({ price: Infinity });             // no invention: only the marks it learned
  hand.vocab = file.vocabulary.map((v) => {
    const origin = v.origin.habit ? { thing: "habit", label: "came with the hand" } : { thing: v.origin.source, label: v.origin.place };
    const m = mark({ ...v, origin });
    m.fam = v.fam; m.uses = v.uses;
    return m;
  });
  hand.nextId = Math.max(...hand.vocab.map((m) => m.id)) + 1;
  hand.invent = false;
  // the colour hand sees the picture in colour and picks an ink per stroke; otherwise the hand as taught
  const colour = !!opts.palette;
  const thing = colour ? lookColour(px, W, H) : look(px, W, H, { stride: 4, name: "picture", colour: 0, sheet: !!opts.sheet, labels: { where: "the picture, " } });
  const d = colour
    ? new ColourDrawing(thing, hand, { ...(file.learnedWith?.drawing || {}), seed: opts.seed ?? 11, restraint: opts.restraint, maxStrokes: opts.maxStrokes, palette: opts.palette, chroma: opts.chroma, transparent: opts.transparent })
    : new Drawing(thing, hand, { seed: opts.seed ?? 11, restraint: opts.restraint, maxStrokes: opts.maxStrokes });
  let batch = [], since = 0;
  const flush = () => { if (batch.length) self.postMessage({ type: "strokes", strokes: batch }); batch = []; };
  for (const ev of d.run()) {
    if (ev.type === "stroke") {
      // a colour hand's stroke carries the ink it chose (as hex) in place of "dark"
      batch.push([ev.stroke.id, colour ? d.lastHex : ev.stroke.dark, Array.from(ev.stroke.pts), ev.stroke.press]);
      if (batch.length >= 25) flush();
      // feedback: every `sync` strokes, wait for the medium's sheet and draw on from what is really there
      if (colour && opts.sync && ++since >= opts.sync) {
        since = 0;
        flush();
        self.postMessage({ type: "sync" });
        const sheet = await new Promise((res) => (answer = res));
        if (sheet) d.setSheet(sheet);
      }
    } else if (ev.type === "done") {
      flush();
      self.postMessage({ type: "done", report: { ...ev.report, synced: d.synced || 0, syncLog: d.syncLog || null }, preview: colour ? { W, H, px: d.render() } : null });
    }
  }
}

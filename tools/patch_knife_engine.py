"""Reapply the bench's knife extension after syncing the upstream Hands engine."""
from pathlib import Path
p=Path(__file__).resolve().parents[1]/'learned/engine/engine.mjs'
s=p.read_text()
old='len: Math.min(240, Math.max(p.len, w * 3)), // a mark is a stroke, never a dab'
new="len: Math.min(240, Math.max(p.len, w * (p.kind === 'knife' ? 0.5 : 3))), // knife facets can be shorter than their width"
if new not in s:
    if old not in s:raise SystemExit('Upstream mark length changed: review knife compatibility before syncing.')
    s=s.replace(old,new)
label="  if (m.kind === 'knife') return `${m.w < 5 ? 'fine edge' : m.len < m.w * 1.5 ? 'short facet' : m.w > 18 ? 'broad spread' : 'blade pull'}${m.bend > 0.4 ? ', following' : ''}`;"
if label not in s:
    anchor='export function describe(m) {'
    if anchor not in s:raise SystemExit('Upstream describe changed: review knife compatibility.')
    s=s.replace(anchor,anchor+'\n'+label)
old_id='this.nextId = 3;'
new_id='this.nextId = Math.max(0, ...this.vocab.map(m => m.id)) + 1;'
if new_id not in s:
    if old_id not in s:raise SystemExit('Upstream hand ID allocation changed: review compatibility.')
    s=s.replace(old_id,new_id)
p.write_text(s)

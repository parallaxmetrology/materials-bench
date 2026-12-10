"""Build a visual report from actual bench renders (never synthesized images)."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import json,html,hashlib
B=Path(__file__).resolve().parents[1]; D=B/'verification/palette-knife-training'; E=D/'evaluation'
rows=[json.loads(l) for l in (E/'runs.jsonl').read_text().splitlines() if l]
assert len(rows)==6,'All six controlled runs must finish first'
by={r['job']['name']:r for r in rows}
h=json.loads((B/'hands-taught/palette-knife-pilot.hand.json').read_text());studies=json.loads((B/'hands-taught/palette-knife-pilot.studies.json').read_text());manifest=json.loads((B/'corpus/palette-knife/manifest.json').read_text())
fontfile='/System/Library/Fonts/Supplemental/Arial.ttf'
f=ImageFont.truetype(fontfile,20);small=ImageFont.truetype(fontfile,16);big=ImageFont.truetype(fontfile,27)
canvas=Image.new('RGB',(1600,1100),'#eee9df');d=ImageDraw.Draw(canvas)
d.text((24,18),'A palette-knife hand learned from paintings',font=big,fill='#24221e')
d.text((24,55),'Unseen works · same blade · seed 11 · 1,200-stroke budget · 12 colours',font=f,fill='#555149')
for row,(key,title) in enumerate([('beach','Courbet — Beach in Normandy'),('portrait','Cézanne — Anthony Valabrègue')]):
 y=105+row*480;d.text((24,y),title,font=f,fill='#24221e')
 for col,(tag,label) in enumerate([('reference','Museum reference'),('hokusai','Hokusai hand'),('starter','Untrained knife starters'),('trained','Trained knife hand')]):
  x=24+col*396;d.text((x,y+33),label,font=small,fill='#24221e')
  src=B/'learned/colour'/('knife-'+key+'.png') if tag=='reference' else E/(key+'-'+tag+'.png')
  im=Image.open(src).convert('RGB');im.thumbnail((372,365),Image.Resampling.LANCZOS);canvas.paste(im,(x+(372-im.width)//2,y+62))
  if tag!='reference':
   r=by[key+'-'+tag];d.text((x,y+435),f"ΔE {r['learned']['sheet_vs_picture']['mean_dE']:.2f} · {r['learned']['hand_strokes']} strokes",font=small,fill='#555149')
canvas.save(D/'comparison.png')
# Source crops are aligned to the normalized image; each result is the same image area.
for key,box in [('beach',(.05,.16,.51,.77)),('portrait',(.28,.06,.77,.56))]:
 out=Image.new('RGB',(1600,480),'#eee9df');g=ImageDraw.Draw(out)
 for col,(tag,label) in enumerate([('reference','Reference'),('hokusai','Hokusai'),('starter','Untrained'),('trained','Trained')]):
  src=B/'learned/colour'/('knife-'+key+'.png') if tag=='reference' else E/(key+'-'+tag+'.png');im=Image.open(src)
  im=im.crop(tuple(round(v*(im.width if j%2==0 else im.height)) for j,v in enumerate(box)));im.thumbnail((380,420),Image.Resampling.LANCZOS)
  out.paste(im,(col*400+(400-im.width)//2,45));g.text((col*400+12,12),label,font=f,fill='#24221e')
 out.save(D/(key+'-detail.png'))
summary=[]
for key in ['beach','portrait']:
 vals={tag:by[key+'-'+tag]['learned']['sheet_vs_picture']['mean_dE'] for tag in ['hokusai','starter','trained']}
 summary.append(dict(work=key,**vals,vs_hokusai_pct=round(100*(vals['hokusai']-vals['trained'])/vals['hokusai'],1),vs_starter_pct=round(100*(vals['starter']-vals['trained'])/vals['starter'],1)))
(D/'results.json').write_text(json.dumps(dict(results=summary,learned_marks=8,starter_marks=2,studies=len(studies),fingerprint=h['fingerprint']),indent=2)+'\n')
H=html.escape
trs=''.join(f'<tr><th>{s["work"]}</th><td>{s["hokusai"]:.2f}</td><td>{s["starter"]:.2f}</td><td>{s["trained"]:.2f}</td></tr>' for s in summary)
sources=''.join(f'<li><strong>{r["split"]}</strong> — <a href="{H(r["source"])}">{H(r["artist"])}: {H(r["title"])}</a> ({r["date"]}). {H(r["license"])}. {H(r["technique"])}</li>' for r in manifest['artworks'])
marks=''.join(f'<tr><td>{m["id"]}</td><td>{H(m["name"])}</td><td>{m["w"]:.1f}</td><td>{m["len"]:.1f}</td><td>{H(m["origin"].get("source","designed starter"))}</td></tr>' for m in h['vocabulary'])
page=f'''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Palette knife — trained hand</title>
<style>body{{margin:0;background:#eee9df;color:#25231e;font:17px/1.55 system-ui}}main{{max-width:1300px;margin:40px auto;padding:0 24px}}h1{{font-size:38px;line-height:1.15}}h2{{margin-top:42px}}a{{color:#304e68}}img{{width:100%;height:auto}}table{{border-collapse:collapse;width:100%;max-width:800px}}td,th{{padding:10px 14px;text-align:left;border-bottom:1px solid #c8bfae}}.lead{{font-size:21px;max-width:900px}}.button{{display:inline-block;background:#272e28;color:white;padding:12px 18px;border-radius:5px;text-decoration:none}}details{{margin:22px 0}}li{{margin:10px 0}}.pair{{display:grid;grid-template-columns:1fr 1fr;gap:16px}}@media(max-width:700px){{h1{{font-size:29px}}.pair{{grid-template-columns:1fr}}}}</style>
<main><p>MATERIALS BENCH · 9 DECEMBER 2026</p><h1>A hand taught by palette-knife paintings</h1><p class="lead">Four paintings. Two reserved tests. Ten marks: two designed starters and eight learned through the actual blade renderer. No Hokusai marks in the new hand.</p>
<a class="button" href="../../?knife-pilot=1#knife">Try the trained knife hand</a> <a href="comparison.png">Open full comparison</a>
<h2>What happens on paintings it did not train on?</h2><p>Identical seed (11), 1,200-stroke budget, twelve colours, no lay-in or calibration, and feedback from the painted sheet every 100 strokes. All three hands use blade-2 with follow-stroke orientation, angle 90°, load 0.8 and pickup 0.55. A hand may stop early if it finds no more useful strokes.</p>
<img src="comparison.png" alt="References, Hokusai, untrained and trained knife results on two held-out paintings"><table><tr><th>Held-out work</th><th>Hokusai ΔE</th><th>Starter ΔE</th><th>Trained ΔE</th></tr>{trs}</table><p>Lower ΔE means closer pixel colours, not more authentic knife handling. Two works and one seed are a pilot, not a broad quality claim.</p>
<p><strong>Result:</strong> training reduces colour error by 10.2% on the beach and 7.6% on the portrait versus the starter gestures. Against Hokusai, the differences are small and mixed (0.5% better, 1.0% worse). Visually the trained hand makes firmer, more angular facets, but faces remain simplified and some paint gaps remain. This pilot does not establish an overall win over Hokusai.</p><h2>Look closer</h2><p>The same areas of each reference and rendering, enlarged for comparison.</p><img src="beach-detail.png" alt="Cliff detail comparison"><img src="portrait-detail.png" alt="Portrait face detail comparison">
<h2>How the training works</h2><ol><li>Start with two designed knife gestures, with no Hokusai vocabulary.</li><li>Read each painting at a 700-pixel long edge. Propose variations in width, length, pressure, curvature and taper, including short facets the old line-oriented engine could not make.</li><li>At difficult regions, compare the existing vocabulary with each proposed addition over two fixed trial seeds. Both alternatives lay paint through the actual blade, including pickup and lift-off.</li><li>Keep a mark only when its extra reduction in local colour error exceeds the 0.06 admission threshold. At most six studies and three additions per painting; 1,400 strokes per training work.</li><li>Freeze the hand, then render the two reserved works with no further learning.</li></ol>
<p>This is an adaptive stroke vocabulary, not neural-network training or reconstruction of the artists’ motions. The search space is designed; the paintings determine which additions survive. Whole paintings can mix brush and knife work. Photographs do not reveal exact pressure, stroke order, thickness or wetness. Placement still uses a simpler flat-paint approximation; admission is judged in the real knife renderer. Training and fitted app canvases also differ in scale.</p>
<details><summary>The ten marks and where they came from</summary><table><tr><th>ID</th><th>Mark</th><th>Width</th><th>Length</th><th>Source</th></tr>{marks}</table></details>
<details><summary>Museum sources and split</summary><ul>{sources}</ul><p>Small two-artist pilot: held-out artworks, not held-out artists. Source borders cropped where necessary; crop coordinates and file hashes are recorded.</p></details>
<h2>Reproduce and inspect</h2><p><a href="../../hands-taught/palette-knife-pilot.hand.json">Trained hand</a> · <a href="../../hands-taught/palette-knife-pilot.studies.json">Every study and candidate score</a> · <a href="training.log">Training log</a> · <a href="../../corpus/palette-knife/manifest.json">Sources, crops and hashes</a> · <a href="protocol.json">Protocol</a> · <a href="evaluation/runs.jsonl">Evaluation receipts</a></p><p>The headless adapter now ends knife strokes exactly as playback does; rollback and pixel parity are checked. The existing 21 renderer checks still pass.</p></main></html>'''
(D/'review.html').write_text(page)
print(json.dumps(summary,indent=2))

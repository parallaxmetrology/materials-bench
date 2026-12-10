from pathlib import Path
import json,numpy as np
V=Path(__file__).resolve().parents[1]/'verification/palette-knife-v2';rows=json.loads((V/'evaluation/metrics.json').read_text());out=[]
for work in ['nga-portrait','flowers']:
 for tag in ['control','new']:
  found=[r for r in rows if r['name']==work+'-'+tag or r['name'].startswith(work+'-'+tag+'-s')]
  if len(found)!=3:raise SystemExit(f'Expected three seeds for {work} {tag}; found {len(found)}')
  result=dict(work=work,variant=tag,seeds=3)
  for key in ['mean_dE','near_bare_pct','ssim','face_dE','face_ssim']:
   if key in found[0]:result[key]=dict(mean=round(float(np.mean([r[key] for r in found])),4),min=min(r[key] for r in found),max=max(r[key] for r in found))
  out.append(result)
(V/'repeat-summary.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out,indent=2))

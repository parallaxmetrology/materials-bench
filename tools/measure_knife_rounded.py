"""Measure actual rendered colours, face structure and physical paint-height gaps."""
from pathlib import Path
import json,sys
import numpy as np
from PIL import Image
from skimage.color import rgb2lab,rgb2gray
from skimage.metrics import structural_similarity
B=Path(__file__).resolve().parents[1];V=B/'verification/palette-knife-v4';E=V/(sys.argv[1] if len(sys.argv)>1 else 'evaluation');regions=json.loads((V/'regions.json').read_text())
rows=[]
all_runs=[json.loads(line) for line in (E/'runs.jsonl').read_text().splitlines()]+json.loads((V/'previous-runs.json').read_text())
for r in all_runs:
 name=r['job']['name'];key=next((k for k in ['nga-portrait','portrait','beach','flowers','monk'] if name.startswith(k+'-')),None)
 if not key:continue
 out=np.array(Image.open(E/(name+'.png')).convert('RGB'))/255
 ref=np.array(Image.open(B/'learned/colour'/('knife-'+key+'.png')).convert('RGB').resize((out.shape[1],out.shape[0]),Image.Resampling.LANCZOS))/255
 covered=np.array(Image.open(E/(name+'.coverage.png')).convert('L'))>127
 mask=~np.all(ref>.96,axis=2);gaps=100*float(np.mean(~covered[mask]))
 de=np.linalg.norm(rgb2lab(out)-rgb2lab(ref),axis=2);ssim=structural_similarity(rgb2gray(ref),rgb2gray(out),data_range=1,gaussian_weights=True,sigma=1.5,use_sample_covariance=False)
 row=dict(name=name,work=key,strokes=r['learned']['bench_strokes'],bench_dE=r['learned']['sheet_vs_picture']['mean_dE'],mean_dE=round(float(de.mean()),3),near_bare_pct=round(gaps,4),ssim=round(float(ssim),4),seconds=r['seconds'])
 for label,box in regions.get(key,{}).items():
  x0,y0,x1,y1=[round(v*(out.shape[1] if i%2==0 else out.shape[0])) for i,v in enumerate(box)];sl=np.s_[y0:y1,x0:x1]
  row[label+'_dE']=round(float(de[sl].mean()),3);row[label+'_ssim']=round(float(structural_similarity(rgb2gray(ref[sl]),rgb2gray(out[sl]),data_range=1,gaussian_weights=True,sigma=1.5,use_sample_covariance=False)),4)
 rows.append(row)
(E/'metrics.json').write_text(json.dumps(rows,indent=2)+'\n');print(json.dumps(rows,indent=2))

from pathlib import Path
import json,shutil
V=Path(__file__).resolve().parents[1]/'verification/palette-knife-v2';E=V/'evaluation'
rows=[json.loads(l) for l in (E/'runs.jsonl').read_text().splitlines() if l];names={r['job']['name'] for r in rows}
for folder in ['reserved-portrait','reserved-flowers']:
    p=V/folder/'runs.jsonl'
    if not p.exists():continue
    for line in p.read_text().splitlines():
        if not line:continue
        r=json.loads(line);name=r['job']['name']
        if name in names:continue
        for suffix in ['.png','.coverage.png']:
            f=V/folder/(name+suffix);assert f.exists(),f;shutil.copy2(f,E/f.name)
        rows.append(r);names.add(name)
(E/'runs.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in rows));print(len(rows),'completed renders collected')

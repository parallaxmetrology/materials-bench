"""Summarise a folder of bench_run.mjs runs: per setting (job name without its _s<seed>), mean colour error, lightness
shift, strokes, character distance from a corpus (with the descriptors that move most), and the share of crisp edges
(tools/edges.py: edges under 2 px wide).

  python3 tools/sweep_table.py <runs dir> <corpus look dir>
"""
import json, os, subprocess, sys, statistics as st
from collections import defaultdict

d, corpus = sys.argv[1], sys.argv[2]
rows = [json.loads(l) for l in open(os.path.join(d, 'runs.jsonl'))]
pngs = [os.path.join(d, r['job']['name'] + '.png') for r in rows]
out = os.path.join(d, 'character.json')
subprocess.run(['python3', os.path.join(os.path.dirname(__file__), 'character.py'), corpus, *pngs, '--json', out], capture_output=True, check=True)
C = json.load(open(out))['images']
eout = os.path.join(d, 'edges.json')
subprocess.run(['python3', os.path.join(os.path.dirname(__file__), 'edges.py'), *pngs, '--json', eout], capture_output=True, check=True)
E = {os.path.basename(k): v for k, v in json.load(open(eout)).items()}
G = defaultdict(list)
for r in rows:
    n = r['job']['name']; key = n.rsplit('_s', 1)[0]; s = r['learned']['sheet_vs_picture']; c = C[n + '.png']
    G[key].append((s['mean_dE'], s['mean_dL'], r['learned']['hand_strokes'], c['distance'], c['z'], E[n + '.png']['crisp_share']))
print(f"{'setting':22s} {'dE':>6s} {'dL':>6s} {'strokes':>8s} {'char':>6s} {'crisp':>6s}   band_1 chroma_fine value_spread edge_kurt")
for k, v in G.items():
    z = {n: st.mean(x[4][n] for x in v) for n in v[0][4]}
    print(f"{k:22s} {st.mean(x[0] for x in v):6.2f} {st.mean(x[1] for x in v):+6.1f} {st.mean(x[2] for x in v):8.0f} {st.mean(x[3] for x in v):6.2f} {100 * st.mean(x[5] for x in v):5.1f}%   {z['band_1']:+6.1f} {z['chroma_fine']:+11.1f} {z['value_spread']:+12.1f} {z['edge_kurtosis']:+9.1f}")

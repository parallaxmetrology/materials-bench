Superseded. These 27 runs used the first version of puddle mixing, folded into advectInkFS's own diffusion. That was
unstable: Homer hand on Hurricane blew up in all three seeds (dE 47-50, saturated false colour). runs/pinned-isolate
(I-*) shows the pool alone causes it and the pin alone does not; runs/pinned-isolate2 (S-*) shows that symmetric
per-face rates did not fix it. The cause was that advectInkFS takes its diffusion from the field before advection,
while advection has already moved it, so a large rate gives a texel a negative weight. The engine now runs the pool
as its own pass (poolFS) and advectInkFS is upstream's again: runs/pinned-isolate3 (T-*) and runs/pinned-confirm2.

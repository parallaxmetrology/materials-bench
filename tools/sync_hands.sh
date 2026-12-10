#!/bin/sh
# Copies the Hands engine, hand library and sample pictures into learned/ (the originals in ../hands stay
# untouched). Run from materials-bench/ whenever hands are added or re-taught.
set -e
SRC=../hands
mkdir -p learned/engine learned/library learned/samples
cp "$SRC"/engine/engine.mjs "$SRC"/engine/media.mjs "$SRC"/engine/paint.mjs learned/engine/
python3 tools/patch_knife_engine.py
cp "$SRC"/library/*.json learned/library/
cp "$SRC"/studio/samples/*.jpg learned/samples/
# the studio's picture list, with credits, as JSON
node -e '
const fs = require("fs");
const src = fs.readFileSync(process.argv[1], "utf8");
const list = [...src.matchAll(/\{ src: "samples\/([^"]+)", name: "([^"]+)" \}/g)].map(m => ({ file: m[1], name: m[2] }));
fs.writeFileSync("learned/samples/index.json", JSON.stringify(list, null, 1));
console.log(list.length, "pictures");
' "$SRC"/studio/studio.mjs
# colour paintings for colour runs, from the Two Drawings and Relief apps' samples (copied, not moved)
mkdir -p learned/colour
cp ../two-drawings/samples/gauguin.jpg ../two-drawings/samples/klimt.jpg ../two-drawings/samples/degas.jpg learned/colour/
cp ../relief/samples/cezanne.jpg ../relief/samples/vermeer.jpg ../relief/samples/towel.jpg learned/colour/
# the Homer watercolour held out from corpus/homer-watercolour (its book image, cropped to the sheet)
cp books/homer-watercolour-heldout/hh-01.jpg learned/colour/hurricane.jpg
cp books/palette-knife-heldout/beach.look.png learned/colour/knife-beach.png
cp books/palette-knife-heldout/portrait.look.png learned/colour/knife-portrait.png
cp books/palette-knife-v2-test/nga-portrait.look.png learned/colour/knife-nga-portrait.png
cp books/palette-knife-v2-test/flowers.look.png learned/colour/knife-flowers.png
cp books/palette-knife-v2/monk.look.png learned/colour/knife-monk.png
cat > learned/colour/index.json <<'J'
[
 { "file": "cezanne.jpg", "name": "Cézanne, Still Life with Apples and a Pot of Primroses (colour)" },
 { "file": "gauguin.jpg", "name": "Gauguin, Vision after the Sermon (colour)" },
 { "file": "klimt.jpg", "name": "Klimt, Mäda Primavesi (colour)" },
 { "file": "degas.jpg", "name": "Degas, Dancers, Pink and Green (colour)" },
 { "file": "towel.jpg", "name": "Degas, Woman with a Towel, pastel (colour)" },
 { "file": "vermeer.jpg", "name": "Vermeer, A Maid Asleep (colour)" },
 { "file": "knife-nga-portrait.png", "name": "Cézanne, Antony Valabrègue NGA (new knife test)" },
 { "file": "knife-flowers.png", "name": "Courbet, Bouquet of Flowers (new knife test)" },
 { "file": "knife-monk.png", "name": "Cézanne, Monk (knife training check)" },
 { "file": "knife-beach.png", "name": "Courbet, Beach in Normandy (knife held-out)" },
 { "file": "knife-portrait.png", "name": "Cézanne, Anthony Valabrègue (knife held-out)" },
 { "file": "hurricane.jpg", "name": "Homer, Hurricane, Bahamas, watercolour (colour; held out from the Homer corpus)" }
]
J
echo "synced $(ls learned/library/*.hand.json | wc -l | tr -d ' ') hands from $SRC"

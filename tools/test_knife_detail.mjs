import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../bench/engine-media.mjs';
import {setMedium} from '../learned/engine/media.mjs';
import {Hand} from '../learned/engine/engine.mjs';
import {lookColour} from '../bench/colour-hand.mjs';
import {loadHand} from '../bench/learned.js';
import {MediumDrawing} from '../bench/medium-hand.mjs';
setMedium('paletteknife_detail');
const fresh=new Hand({price:0.03});
assert.equal(fresh.nextId,4,'three starters require first learned ID 4');
assert(!fresh.vocab.some(m=>m.id===fresh.nextId),'new mark must not alias a starter');
const W=64,H=64,px=new Uint8ClampedArray(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4;px[i]=px[i+1]=px[i+2]=x<32?40:210;px[i+3]=255;}
const thing=lookColour(px,W,H),sheet=px.slice(),medium={W,H,render:()=>sheet};
const d=new MediumDrawing(thing,new Hand({price:Infinity}),{medium,palette:[[30,0,0]],restraint:0,cost:.000035,mediumEdgeWeight:2});
assert(d.mediumError(0,0,W-1,H-1)<.00001,'exact target has zero colour/edge error');
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4;sheet[i]=sheet[i+1]=sheet[i+2]=x<35?40:210;}
d.mediumEdgeWeight=0;const colourOnly=d.mediumError(0,0,W-1,H-1);d.mediumEdgeWeight=2;const withEdges=d.mediumError(0,0,W-1,H-1);assert(withEdges>colourOnly,'edge loss penalizes shifted feature boundaries');
const manifest=JSON.parse(fs.readFileSync('corpus/palette-knife-v2/manifest.json'));const book=JSON.parse(fs.readFileSync('books/palette-knife-v2/things.json'));
assert.equal(manifest.training_artworks,6);assert.equal(book.length,8);
const test=new Set(manifest.new_reserved_tests);assert(book.every(x=>!test.has(x.id)&&!test.has(x.parent_artwork)));assert(book.filter(x=>x.parent_artwork).every(x=>book.some(p=>p.id===x.parent_artwork)));
const pilot=JSON.parse(fs.readFileSync('hands-taught/palette-knife-pilot.hand.json'));const control=JSON.parse(fs.readFileSync('hands-taught/palette-knife-control.hand.json'));assert.deepEqual(pilot.vocabulary,control.vocabulary);
const savedFetch=globalThis.fetch;
globalThis.fetch=async()=>({json:async()=>({vocabulary:[{id:1},{id:1}]})});
await assert.rejects(()=>loadHand('test.hand.json'),/duplicate mark IDs/);
globalThis.fetch=savedFetch;
const result={passed:true,checks:['unique IDs with three initial gestures','invalid duplicate-ID hands rejected before playback','exact-match edge loss is zero','shifted feature edges cost extra','six works and eight training views','no new test works or crops enter training','control vocabulary matches pilot exactly'],colourOnly,withEdges};fs.writeFileSync('verification/palette-knife-v2/checks.json',JSON.stringify(result,null,2));console.log(result);

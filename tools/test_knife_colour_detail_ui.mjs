import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-colour-detail=1#knife'});
try {
const state=await page.eval(`(async()=>{while(!window.bench||bench.busy||document.querySelector('#lMax').value!=='4800')await new Promise(r=>setTimeout(r,100));return {medium:bench.medium.id,params:bench.params,hand:document.querySelector('#lHand').selectedOptions[0].textContent,max:document.querySelector('#lMax').value,palette:document.querySelector('#lPal').value,sync:document.querySelector('#lSync').value,restraint:document.querySelector('#lRestraint').value};})()`);
assert.equal(state.medium,'knife');assert.equal(state.params.contact,'rounded face');assert.equal(state.params.overlap,'wet blend');assert.match(state.hand,/varied gestures and colour detail/);assert.equal(state.max,'4800');assert.equal(state.palette,'24');assert.equal(state.restraint,'0');assert.equal(state.sync,'25');
const replay=await page.eval(`(async()=>{
 await dev.learn('Palette knife, varied gestures and colour detail',{pic:'Cézanne, Antony',max:100,ink:'colourhand',lay:'off',cal:'off',sync:25,pal:24,restraint:0,seed:11,maxMs:60000});
 const strokes=JSON.parse(JSON.stringify(bench.strokes));
 if(!strokes.some(s=>s.src?.gesture))throw Error('No varied strokes in integration check');
 if(!strokes.every(s=>s.params.orientation==='follow stroke'&&s.params.mode==='paint'))throw Error('Missing shared saved settings');
 if(!strokes.filter(s=>s.src?.gesture).every(s=>s.params.contact==='rounded face'&&s.params.overlap==='wet blend'))throw Error('Wet settings missing from varied strokes');
 const {Knife}=await import('/media/knife.js'),{play}=await import('/bench/core.js');const sheet=new Knife(document.createElement('div'),960,640);
 for(const s of strokes)await play(sheet,s,{}, {realtime:false});bench.inst.flush();
 const identical=sheet.H.every((v,i)=>v===bench.inst.H[i])&&sheet.C.every((v,i)=>v===bench.inst.C[i])&&sheet.px.every((v,i)=>v===bench.inst.px[i]);sheet.destroy();
 if(!identical)throw Error('Actual app export does not replay identically');return {strokes:strokes.length,varied:strokes.filter(s=>s.src?.gesture).length,identical};
})()`);
await page.send('Page.navigate',{url:`http://127.0.0.1:${page.port}/verification/palette-knife-v7/review.html`});
await page.eval(`(async()=>{while(!document.querySelector('#wipe'))await new Promise(r=>setTimeout(r,100));await Promise.all([...document.images].map(im=>im.decode()));return true})()`);
const links=await page.eval(`Promise.all([...document.querySelectorAll('a')].filter(a=>a.origin===location.origin).map(async a=>({url:a.href,status:(await fetch(a.href)).status})))`);assert(links.every(x=>x.status===200));
const slider=await page.eval(`(()=>{const s=document.querySelector('#wipe');s.value=25;s.dispatchEvent(new Event('input'));return document.querySelector('#newImage').style.clipPath})()`);assert.match(slider,/25/);
const desktop=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('verification/palette-knife-v7/review-desktop.png',Buffer.from(desktop.data,'base64'));
await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});const mobile=await page.eval(`({width:innerWidth,scroll:document.documentElement.scrollWidth})`);assert(mobile.scroll<=mobile.width+1);
const shot=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('verification/palette-knife-v7/review-mobile.png',Buffer.from(shot.data,'base64'));
fs.writeFileSync('verification/palette-knife-v7/ui-checks.json',JSON.stringify({passed:true,state,replay,links,mobile,slider},null,2));console.log({passed:true,state,replay,mobile});
}finally{await page.close()}

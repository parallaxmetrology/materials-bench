import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-overlap=1#knife'});
try {
const state=await page.eval(`(async()=>{while(!window.bench||bench.busy||document.querySelector('#lMax').value!=='4200')await new Promise(r=>setTimeout(r,100));return {medium:bench.medium.id,params:bench.params,hand:document.querySelector('#lHand').selectedOptions[0].textContent,max:document.querySelector('#lMax').value,palette:document.querySelector('#lPal').value,sync:document.querySelector('#lSync').value,restraint:document.querySelector('#lRestraint').value};})()`);
assert.equal(state.medium,'knife');assert.equal(state.params.contact,'rounded face');assert.equal(state.params.overlap,'wet blend');assert.match(state.hand,/fine edges and tips/);assert.equal(state.max,'4200');assert.equal(state.palette,'24');assert.equal(state.restraint,'0');assert.equal(state.sync,'25');
await page.send('Page.navigate',{url:`http://127.0.0.1:${page.port}/verification/palette-knife-v5/review.html`});
await page.eval(`(async()=>{while(!document.querySelector('#wipe'))await new Promise(r=>setTimeout(r,100));await Promise.all([...document.images].map(im=>im.decode()));return true})()`);
const links=await page.eval(`Promise.all([...document.querySelectorAll('a')].filter(a=>a.origin===location.origin).map(async a=>({url:a.href,status:(await fetch(a.href)).status})))`);assert(links.every(x=>x.status===200));
const slider=await page.eval(`(()=>{const s=document.querySelector('#wipe');s.value=25;s.dispatchEvent(new Event('input'));return document.querySelector('#newImage').style.clipPath})()`);assert.match(slider,/25/);
const desktop=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('verification/palette-knife-v5/review-desktop.png',Buffer.from(desktop.data,'base64'));
await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});const mobile=await page.eval(`({width:innerWidth,scroll:document.documentElement.scrollWidth})`);assert(mobile.scroll<=mobile.width+1);
const shot=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('verification/palette-knife-v5/review-mobile.png',Buffer.from(shot.data,'base64'));
fs.writeFileSync('verification/palette-knife-v5/ui-checks.json',JSON.stringify({passed:true,state,links,mobile,slider},null,2));console.log({passed:true,state,mobile});
}finally{await page.close()}

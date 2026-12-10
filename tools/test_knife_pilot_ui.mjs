import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-pilot=1#knife'});
try {
const state=await page.eval(`(async()=>{while(bench.busy||!document.querySelector('#lHand option')) await new Promise(r=>setTimeout(r,100));return {medium:bench.medium.id,params:bench.params,hand:document.querySelector('#lHand').selectedOptions[0].textContent,pic:document.querySelector('#lPic').selectedOptions[0].textContent,max:document.querySelector('#lMax').value,sync:document.querySelector('#lSync').value,cal:document.querySelector('#lCal').value};})()`);
assert.equal(state.medium,'knife');assert.match(state.hand,/Courbet and Cézanne/);assert.match(state.pic,/Beach/);assert.equal(state.params.orientation,'follow stroke');assert.equal(state.max,'1200');assert.equal(state.sync,'100');assert.equal(state.cal,'off');
await page.send('Page.navigate',{url:`http://127.0.0.1:${page.port}/verification/palette-knife-training/review.html`});
await page.eval(`(async()=>{while(!document.querySelector('h1')?.textContent.includes('A hand taught'))await new Promise(r=>setTimeout(r,100));await Promise.all([...document.images].map(im=>im.decode()));return true})()`);
const links=await page.eval(`(async()=>Promise.all([...document.querySelectorAll('a')].filter(a=>a.origin===location.origin).map(async a=>({url:a.href,status:(await fetch(a.href)).status}))))()`);
assert(links.every(x=>x.status===200));
const shot=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('verification/palette-knife-training/review-desktop.png',Buffer.from(shot.data,'base64'));
await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
const mobile=await page.eval(`({width:innerWidth,scroll:document.documentElement.scrollWidth})`);assert(mobile.scroll<=mobile.width+1);
const small=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('verification/palette-knife-training/review-mobile.png',Buffer.from(small.data,'base64'));
fs.writeFileSync('verification/palette-knife-training/preset-ui-checks.json',JSON.stringify({passed:true,state,links,mobile},null,2));console.log({passed:true,state,mobile});
} finally {await page.close();}

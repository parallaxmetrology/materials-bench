// Exercise the published URL or a local /materials-bench/ mount, including export replay.
// node tools/test_release.mjs <https://.../materials-bench/|--nested> <output directory>
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import net from 'node:net';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {open} from './headless.mjs';
const [target='--nested',out='release-checks']=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
let server,mount,base=target;const page=await open({log:true});
const check=async expression=>page.eval(`(async()=>{${expression}})()`);
const go=async url=>{await page.send('Page.navigate',{url});await new Promise(r=>setTimeout(r,400));};
try{
 if(target==='--nested'){
  mount=fs.mkdtempSync(path.join(os.tmpdir(),'materials-release-'));fs.symlinkSync(process.cwd(),path.join(mount,'materials-bench'),'dir');
  const port=await new Promise(r=>{const s=net.createServer().listen(0,()=>{const p=s.address().port;s.close(()=>r(p))})});server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:mount,stdio:'ignore'});base=`http://127.0.0.1:${port}/materials-bench/`;
  for(let i=0;i<50;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,100));}
 }
 await go(base+'?knife-colour-detail=1#knife');
 const preset=await check(`const until=Date.now()+30000;while((!window.bench||bench.busy||document.querySelector('#lMax')?.value!=='4800')&&Date.now()<until)await new Promise(r=>setTimeout(r,100));if(!window.bench)throw Error('Bench did not load');return {medium:bench.medium.id,hand:document.querySelector('#lHand').selectedOptions[0].textContent,max:document.querySelector('#lMax').value,params:bench.params};`);
 assert.equal(preset.max,'4800');assert.equal(preset.medium,'knife');assert.match(preset.hand,/varied gestures and colour detail/);assert.equal(preset.params.overlap,'wet blend');
 const painting=await check(`await import(${JSON.stringify(base+'bench/dev.js')});const r=await dev.learn('Palette knife, varied gestures and colour detail',{pic:'Cézanne, Antony',max:100,ink:'colourhand',lay:'off',cal:'off',sync:25,pal:24,restraint:0,seed:11,maxMs:60000});const {Knife}=await import(${JSON.stringify(base+'media/knife.js')}),{play}=await import(${JSON.stringify(base+'bench/core.js')});const s=new Knife(document.createElement('div'),960,640);for(const st of bench.strokes)await play(s,st,{}, {realtime:false});bench.inst.flush();const identical=['H','C','px'].every(key=>s[key].every((v,i)=>v===bench.inst[key][i]));s.destroy();if(!identical)throw Error('Replay differs');return {strokes:bench.strokes.length,finishing:r.learned.finishing.version,corrections:r.learned.finishing.correction.accepted,replayIdentical:identical};`);
 assert.equal(painting.strokes,100);assert(painting.corrections>0);
 const pencil=await check(`const r=await dev.run('pencil');if(r.rows.length!==5)throw Error('Pencil regression');return {strokes:r.rows.length};`);
 await go(base+'about.html#palette-knife');
 const about=await check(`const until=Date.now()+30000;while(!document.querySelector('#spSel option[value="knife"]')&&Date.now()<until)await new Promise(r=>setTimeout(r,100));await Promise.all([...document.images].map(im=>im.decode()));if(!document.querySelector('#palette-knife'))throw Error('Missing knife update');document.querySelector('#spSel').value='knife';document.querySelector('#spRun').click();while(document.querySelector('#spRun').disabled&&Date.now()<until)await new Promise(r=>setTimeout(r,100));if(document.querySelector('#spStatus').textContent!=='Done.')throw Error(document.querySelector('#spStatus').textContent);document.querySelector('#palette-knife').scrollIntoView();return {images:document.images.length,liveKnifeFigure:true};`);
 const shot=await page.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'about-desktop.png'),Buffer.from(shot.data,'base64'));
 await go(base+'verification/palette-knife-v7/review.html');
 const review=await check(`const until=Date.now()+30000;while(!document.querySelector('#wipe')&&Date.now()<until)await new Promise(r=>setTimeout(r,100));await Promise.all([...document.images].map(im=>im.decode()));const links=await Promise.all([...document.querySelectorAll('a')].filter(a=>a.origin===location.origin).map(async a=>({url:a.href,status:(await fetch(a.href)).status})));document.querySelector('#work').value='nga-portrait';document.querySelector('#work').dispatchEvent(new Event('change'));await document.querySelector('#newImage').decode();document.querySelector('#wipe').value=25;document.querySelector('#wipe').dispatchEvent(new Event('input'));return {links,clip:document.querySelector('#newImage').style.clipPath};`);
 assert(review.links.every(x=>x.status===200));assert.match(review.clip,/25/);
 await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});const mobile=await check(`return {width:innerWidth,scroll:document.documentElement.scrollWidth};`);assert(mobile.scroll<=mobile.width+1);
 const shot2=await page.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'review-mobile.png'),Buffer.from(shot2.data,'base64'));
 const result={passed:true,base,preset,painting,pencil,about,review,mobile};fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}finally{await page.close();server?.kill();if(mount)fs.rmSync(mount,{recursive:true,force:true});}

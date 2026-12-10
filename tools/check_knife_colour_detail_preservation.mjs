import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {open} from './headless.mjs';
const out='verification/palette-knife-v7',page=await open();
const rows=fs.readFileSync(out+'/evaluation/runs.jsonl','utf8').trim().split('\n').map(JSON.parse);
const oldRows=fs.readFileSync('verification/palette-knife-v6/evaluation/runs.jsonl','utf8').trim().split('\n').map(JSON.parse);
const checks=[],proofFile=out+'/preservation-checks.json',prior=fs.existsSync(proofFile)?JSON.parse(fs.readFileSync(proofFile)):{replays:{}},replays={};
try{
 for(const r of rows){
  const name=r.job.name,key=name.startsWith('nga-')?'nga-portrait':'portrait';
  const old=oldRows.find(x=>x.job.name===name.replace('detail','varied'));
  assert.deepEqual(r.learned.broad_gestures,old.learned.broad_gestures);checks.push(name+': all broad-gesture choices and statistics unchanged');
  const strokes=JSON.parse(fs.readFileSync(out+'/evaluation/'+name+'.strokes.json'));
  assert.equal(strokes.length,4800);assert.equal(r.learned.finishing.accepted,1800);assert(r.learned.finishing.minAcceptedGain>0);
  if(r.job.seed===11){
   const previous=JSON.parse(fs.readFileSync('verification/palette-knife-v6/evaluation/'+name.replace('detail','varied')+'.strokes.json'));
   for(let i=0;i<4200;i++)for(const key of ['points','size','color','params'])assert.deepEqual(strokes[i][key],previous[i][key]);
   checks.push(name+': all 4200 existing paths, pressures, widths, colours and paint settings exactly unchanged');
  }
  const signature=createHash('sha256').update(fs.readFileSync(out+'/evaluation/'+name+'.strokes.json')).update(fs.readFileSync(out+'/evaluation/'+name+'.png')).digest('hex');
  if(prior.replays?.[name]?.signature===signature){replays[name]=prior.replays[name];checks.push(name+': complete saved painting replays pixel-identically');continue;}
  const result=await page.eval(`(async()=>{
   const {Knife}=await import('/media/knife.js'),{play}=await import('/bench/core.js'),{pictureFrom,fitTo}=await import('/bench/learned.js');
   const strokes=await(await fetch('/${out}/evaluation/${name}.strokes.json')).json(),sheet=new Knife(document.createElement('div'),960,640);
   for(let i=0;i<strokes.length;i++){await play(sheet,strokes[i],{},{realtime:false});if(i%100===0)await new Promise(r=>setTimeout(r,0));}
   const pic=await pictureFrom('/learned/colour/knife-${key}.png',700),fit=fitTo(pic.W,pic.H);
   const c=document.createElement('canvas');c.width=Math.round(pic.W*fit.s);c.height=Math.round(pic.H*fit.s);c.getContext('2d').drawImage(sheet.snapshot(),Math.round(fit.ox),Math.round(fit.oy),c.width,c.height,0,0,c.width,c.height);
   const png=c.toDataURL(),actual=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   const expected=new Image();expected.src='/'+${JSON.stringify(out)}+'/evaluation/'+${JSON.stringify(name)}+'.png';await expected.decode();c.getContext('2d').drawImage(expected,0,0);const expectedPixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   if(!actual.every((v,i)=>v===expectedPixels[i]))throw Error('Full painting replay pixels differ');
   sheet.destroy();return png;
  })()`);
  fs.writeFileSync(out+'/'+name+'.replay.png',Buffer.from(result.split(',')[1],'base64'));replays[name]={signature,pixelIdentical:true};checks.push(name+': complete saved painting replays pixel-identically');
 }
 fs.writeFileSync(out+'/preservation-checks.json',JSON.stringify({checks,replays},null,2)+'\n');console.log(JSON.stringify({checks,replays},null,2));
}finally{await page.close()}

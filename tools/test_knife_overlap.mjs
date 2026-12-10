import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-overlap=1#knife',log:true});
try{
 const result=await page.eval(`(async()=>{
 const {Knife}=await import('/media/knife.js'),{play}=await import('/bench/core.js');
 let code=await(await fetch('/verification/palette-knife-v5/before/media/knife.js')).text();code=code.replace('../bench/core.js',location.origin+'/bench/core.js').replace('./sheet2d.js',location.origin+'/media/sheet2d.js');
 const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'})),Old=(await import(url)).Knife;URL.revokeObjectURL(url);
 const host=document.createElement('div'),sheet=new Knife(host,200,180),old=new Old(host,200,180),checks=[];
 const check=(name,ok)=>{if(!ok)throw Error(name);checks.push(name)};
 const base={mode:'paint',orientation:'follow stroke',angle:90,contact:'rounded face',load:.8,pickup:.55};
 const stroke=(overlap,contact='rounded face',size=18)=>({color:'#b03b28',size,params:{...base,overlap,contact},points:[{x:40,y:90,p:.7,t:0},{x:160,y:90,p:.7,t:100}]});
 const same=()=>sheet.H.every((v,i)=>v===old.H[i])&&sheet.C.every((v,i)=>v===old.C[i])&&sheet.px.every((v,i)=>v===old.px[i]);
 for(const contact of ['face','rounded face','edge','tip']){
  sheet.clear();old.clear();const s=stroke('layered',contact);await play(sheet,s,base,{realtime:false});await play(old,s,base,{realtime:false});check('existing '+contact+' is pixel/paint identical',same());
 }
 for(const contact of ['edge','tip','rounded face']){
  sheet.clear();old.clear();const s=stroke('wet blend',contact,contact==='rounded face'?2:7);await play(sheet,s,base,{realtime:false});await play(old,s,base,{realtime:false});check('wet mode preserves fine '+contact,same());
 }
 const sum=a=>a.reduce((n,v)=>n+v,0),mass=s=>sum(s.H)+s.lanes.reduce((n,l)=>n+l.volume,0);
 sheet.clear();const first=stroke('wet blend');sheet.begin(first.points[0],first);const mass0=mass(sheet);sheet.move(first.points[1]);sheet.end();
 check('wet contact conserves paint on blank canvas',Math.abs(mass(sheet)-mass0)/mass0<1e-6);
 const sparse=sheet.H.slice();sheet.clear();await play(sheet,{...first,points:Array.from({length:81},(_,i)=>({x:40+120*i/80,y:90,p:.7,t:100*i/80}))},base,{realtime:false});
 check('wet height is event-density invariant',sheet.H.every((v,i)=>v===sparse[i]));
 const metrics={};
 for(const overlap of ['layered','wet blend']){
  sheet.clear();const blue={...stroke('layered'),color:'#2848b0',size:35};await play(sheet,blue,base,{realtime:false});const before=sheet.H.slice();
  const red=stroke(overlap);sheet.begin(red.points[0],red);const loaded=mass(sheet);sheet.move(red.points[1]);sheet.end();
  check(overlap+' crossing conserves existing plus loaded paint',Math.abs(mass(sheet)-loaded)/loaded<1e-6);
  const k=90*200+100;metrics[overlap]={height:sheet.H[k],rgb:Array.from(sheet.C.slice(k*3,k*3+3)),meanAddedHeight:(sum(sheet.H)-sum(before))/200/180};
 }
 check('wet overlap retains more underlying blue pigment',metrics['wet blend'].rgb[2]>metrics.layered.rgb[2]);
 check('wet overlap avoids another full paint slab',metrics['wet blend'].height<metrics.layered.height);
 // Real high ridges should be skimmed into the finite blade, not erased by blur.
 sheet.clear();for(let y=0;y<180;y++)for(let x=0;x<200;x++){const k=y*200+x;sheet.H[k]=(x===99||x===100)?3:1.4;sheet.C.set([80,90,70],k*3)}
 const ridgeBefore=sheet.H[90*200+100]-sheet.H[90*200+98];await play(sheet,stroke('wet blend'),base,{realtime:false});const ridgeAfter=sheet.H[90*200+100]-sheet.H[90*200+98];
 check('wet blade reduces an existing height seam',ridgeAfter<ridgeBefore*.9);
 check('paint relief remains after levelling',ridgeAfter>.05&&sheet.H[90*200+98]>1);
 check('all paint remains finite and nonnegative',sheet.H.every(v=>Number.isFinite(v)&&v>=0)&&sheet.C.every(v=>Number.isFinite(v)&&v>=0&&v<=255));
 const H=sheet.H.slice();await play(sheet,{...stroke('wet blend'),points:stroke('wet blend').points.map(p=>({...p,p:0}))},base,{realtime:false});check('zero-pressure wet pass changes nothing',sheet.H.every((v,i)=>v===H[i]));
 for(let n=0;n<200&&document.querySelector('#lMax').value!=='4200';n++)await new Promise(r=>setTimeout(r,20));
 check('wet portrait preset retains detail hand and budget',bench.params.overlap==='wet blend'&&bench.params.contact==='rounded face'&&document.querySelector('#lHand').selectedOptions[0].textContent.includes('fine edges')&&document.querySelector('#lMax').value==='4200');
 sheet.destroy();old.destroy();return {checks,metrics,ridgeBefore,ridgeAfter};
 })()`);
 fs.writeFileSync('verification/palette-knife-v5/checks.json',JSON.stringify(result,null,2)+'\n');console.log(result);
}finally{await page.close()}

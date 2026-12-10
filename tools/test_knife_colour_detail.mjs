import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-colour-detail=1#knife',log:true});
try {
 const result=await page.eval(`(async()=>{
 for(let n=0;n<200&&document.querySelector('#lMax').value!=='4800';n++)await new Promise(r=>setTimeout(r,20));
 const {Knife}=await import('/media/knife.js'),{copyPatch,renderStroke,finishKnife}=await import('/bench/knife-detail.mjs'),{play}=await import('/bench/core.js');
 const host=document.createElement('div'),sheet=new Knife(host,160,160),patch=new Knife(host,48,48),checks=[];
 const check=(name,ok)=>{if(!ok)throw Error(name);checks.push(name);};
 const params={orientation:'follow stroke',angle:90,contact:'face',load:.8,pickup:.55};
 const stroke=(contact,size=3)=>({color:'#91362b',size,params:{...params,contact},points:[{x:69,y:72,p:.1,t:0},{x:77,y:75,p:.9,t:30},{x:84,y:76,p:.08,t:60}]});
 const base={...stroke('face',18),color:'#ac8672'};renderStroke(sheet,base);
 const initialH=sheet.H.slice(),initialC=sheet.C.slice();
 const masks=[];
 for(const contact of ['face','edge','tip']){
   sheet.H.set(initialH);sheet.C.set(initialC);sheet.markAll();sheet.flush();copyPatch(sheet,patch,54,52);
   const local={...stroke(contact),points:stroke(contact).points.map(p=>({...p,x:p.x-54,y:p.y-52}))};
   renderStroke(patch,local);await play(sheet,stroke(contact),params,{realtime:false});
   let error=0,pixelError=0,heightError=0;
   for(let y=2;y<46;y++)for(let x=2;x<46;x++){
     const a=y*48+x,b=(y+52)*160+x+54;heightError=Math.max(heightError,Math.abs(patch.H[a]-sheet.H[b]));
     for(let c=0;c<3;c++)error=Math.max(error,Math.abs(patch.C[a*3+c]*patch.H[a]-sheet.C[b*3+c]*sheet.H[b]));
     for(let c=0;c<4;c++)pixelError=Math.max(pixelError,Math.abs(patch.px[a*4+c]-sheet.px[b*4+c]));
   }
   check(contact+' patch/full-sheet paint and pixel rounding agree '+JSON.stringify({heightError,pigmentError:error,pixelError}),heightError<.00001&&error<.25&&pixelError<=1);
   masks.push(Array.from(sheet.H).reduce((sum,v,i)=>sum+Math.abs(v-initialH[i]),0));
   check(contact+' finite nonnegative paint',Array.from(sheet.H).every(v=>Number.isFinite(v)&&v>=0));
 }
 check('contacts produce distinct paint footprints',new Set(masks.map(v=>v.toFixed(4))).size===3);
 sheet.clear();renderStroke(sheet,stroke('tip',.4));const fine=Array.from(sheet.H).filter(v=>v>.05).length;
 sheet.clear();renderStroke(sheet,stroke('tip',1));check('subpixel tip is narrower',fine<Array.from(sheet.H).filter(v=>v>.05).length);
 const source=new Knife(host,160,160);renderStroke(source,base);renderStroke(source,stroke('tip',1));
 const pic={W:160,H:160,px:source.px.slice()},fit={s:1,ox:0,oy:0};
 const runs=[];
 for(let i=0;i<2;i++){
   sheet.clear();renderStroke(sheet,base);const r=await finishKnife(sheet,pic,fit,{maxStrokes:8,maxAttempts:16,seed:17,colourDetail:true});
   check('every accepted stroke improves actual-render objective '+i,r.report.accepted>0&&r.report.minAcceptedGain>0);
   runs.push({strokes:r.strokes,H:sheet.H.slice(),px:sheet.px.slice()});
 }
 check('deterministic candidate selection',JSON.stringify(runs[0].strokes)===JSON.stringify(runs[1].strokes));
 sheet.clear();renderStroke(sheet,base);for(const s of runs[0].strokes)await play(sheet,s,params,{realtime:false});
 check('saved stroke replay preserves contact, paint and pixels',sheet.H.every((v,i)=>v===runs[0].H[i])&&sheet.px.every((v,i)=>v===runs[0].px[i]));
 const legacySource=await(await fetch('/verification/palette-knife-v7/before/bench/knife-detail.mjs')).text();
 const legacy=await import(URL.createObjectURL(new Blob([legacySource.replace("'../media/knife.js'",JSON.stringify(location.origin+"/media/knife.js")).replace("'./core.js'",JSON.stringify(location.origin+"/bench/core.js"))],{type:'text/javascript'})));
 const defaultRuns=[];
 for(const fn of [legacy.finishKnife,finishKnife]){sheet.clear();renderStroke(sheet,base);const r=await fn(sheet,pic,fit,{maxStrokes:8,maxAttempts:16,seed:17});defaultRuns.push({strokes:r.strokes,H:sheet.H.slice(),C:sheet.C.slice(),px:sheet.px.slice()});}
 check('legacy default finishing retains identical strokes, paint and pixels',JSON.stringify(defaultRuns[0].strokes)===JSON.stringify(defaultRuns[1].strokes)&&['H','C','px'].every(key=>defaultRuns[0][key].every((v,i)=>v===defaultRuns[1][key][i])));
 const previous=sheet.H.slice();const stopped=await finishKnife(sheet,pic,fit,{maxStrokes:8,cancelled:()=>true});
 check('cancel adds no paint',stopped.strokes.length===0&&sheet.H.every((v,i)=>v===previous[i]));
 check('preset selects new hand and 4800 budget '+JSON.stringify({hand:document.querySelector('#lHand').selectedOptions[0].textContent,max:document.querySelector('#lMax').value}),document.querySelector('#lHand').selectedOptions[0].textContent.includes('colour detail')&&document.querySelector('#lMax').value==='4800');
 sheet.destroy();patch.destroy();source.destroy();return {checks,maskMass:masks,finePixels:fine};
 })()`);
 fs.writeFileSync('verification/palette-knife-v7/checks.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await page.close();}

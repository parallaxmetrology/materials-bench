import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-varied=1#knife',log:true});
try{
 const r=await page.eval(`(async()=>{
 const {createKnifeGestures}=await import('/bench/knife-gestures.mjs'),{Knife}=await import('/media/knife.js'),{play}=await import('/bench/core.js');
 const px=new Uint8ClampedArray(200*180*4);for(let i=0;i<px.length;i+=4){px[i]=120;px[i+1]=110;px[i+2]=90;px[i+3]=255}
 const pic={W:200,H:180,px},fit={ox:0,oy:0,s:1},params={mode:'paint',orientation:'follow stroke',angle:90,contact:'rounded face',overlap:'wet blend',load:.8,pickup:.55};
 const checks=[],check=(name,ok)=>{if(!ok)throw Error(name);checks.push(name)};
 const stroke=(x=50,size=12)=>({size,color:'#87634c',src:{mark:4},kind:'knife',points:[{x,y:50,p:.7,t:0},{x:x+15,y:70,p:.9,t:40},{x:x+38,y:80,p:.55,t:80}]});
 const gen=createKnifeGestures(pic,fit,{seed:11,params}),s=stroke(),before=JSON.stringify(s),a=gen.apply(s),b=createKnifeGestures(pic,fit,{seed:11,params}).apply(s);
 check('gesture does not mutate original path',JSON.stringify(s)===before);
 check('same seed and path give identical variation',JSON.stringify(a)===JSON.stringify(b));
 const small=stroke(50,4);check('small strokes remain exactly untouched',gen.apply(small)===small);
 const edgePx=px.slice();for(let y=0;y<180;y++)for(let x=0;x<200;x++){const j=(y*200+x)*4;for(let c=0;c<3;c++)edgePx[j+c]=x<50?10:240;}
 const protectedStroke=stroke(50);check('strong reference boundary is protected',createKnifeGestures({...pic,px:edgePx},fit,{seed:11,params}).apply(protectedStroke)===protectedStroke);
 const thinPx=px.slice();for(let y=0;y<180;y++){const j=(y*200+50)*4;thinPx[j]=thinPx[j+1]=thinPx[j+2]=5;}
 check('thin dark detail between similar sides is protected',createKnifeGestures({...pic,px:thinPx},fit,{seed:11,params}).apply(protectedStroke)===protectedStroke);
 const marks=[];for(let i=0;i<60;i++)marks.push(gen.apply(stroke(20+i*1.7)));
 const report=gen.report();check('all four broad gesture families occur',Object.keys(report.families).length===4);
 check('broad widths actually vary',report.widthRatioRange[0]<.9&&report.widthRatioRange[1]>1.1);
 check('pressure profiles and paint loads vary',new Set(marks.map(m=>m.points[8].p.toFixed(3))).size>=4&&new Set(marks.map(m=>m.params.load.toFixed(3))).size>=3);
 check('ridge sides and phases vary',new Set(marks.map(m=>m.params.ridgeSide)).size===2&&new Set(marks.map(m=>m.params.ridgePhase)).size>20);
 check('all varied geometry and pressure stay finite and bounded',marks.every(m=>m.size>0&&m.points.every(p=>[p.x,p.y,p.p,p.t].every(Number.isFinite)&&p.p>=.02&&p.p<=1)));
 let code=await(await fetch('/verification/palette-knife-v6/before/media/knife.js')).text();code=code.replace('../bench/core.js',location.origin+'/bench/core.js').replace('./sheet2d.js',location.origin+'/media/sheet2d.js');const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'})),Old=(await import(url)).Knife;URL.revokeObjectURL(url);
 const host=document.createElement('div'),sheet=new Knife(host,200,180),old=new Old(host,200,180);
 for(const contact of ['rounded face','edge','tip']){
  sheet.clear();old.clear();await play(sheet,s,{...params,contact},{realtime:false});await play(old,s,{...params,contact},{realtime:false});check('previous '+contact+' remains paint/pixel identical',sheet.H.every((v,i)=>v===old.H[i])&&sheet.C.every((v,i)=>v===old.C[i])&&sheet.px.every((v,i)=>v===old.px[i]));
 }
 sheet.clear();const rendered=[];for(const m of marks.slice(0,12)){const saved={...m,params:{...params,...m.params}};await play(sheet,saved,{}, {realtime:false});rendered.push(saved)}const H=sheet.H.slice(),C=sheet.C.slice(),image=sheet.px.slice();sheet.clear();for(const m of JSON.parse(JSON.stringify(rendered)))await play(sheet,m,{}, {realtime:false});
 check('saved varied strokes replay exactly',sheet.H.every((v,i)=>v===H[i])&&sheet.C.every((v,i)=>v===C[i])&&sheet.px.every((v,i)=>v===image[i]));
 check('varied paint stays finite and nonnegative',sheet.H.every(v=>Number.isFinite(v)&&v>=0));
 sheet.clear();const chooser=createKnifeGestures(pic,fit,{seed:11,params}),kept=[];
 for(let i=0;i<20;i++)kept.push(await chooser.paint(sheet,stroke(20+i*4)));
 const selectionReport=chooser.report();check('actual renderer tests proposed broad gestures',selectionReport.trials===20);
 check('accepted gestures never worsen local actual-render loss',selectionReport.varied>0&&selectionReport.minAcceptedGain>=0);
 check('unhelpful proposals keep the original stroke',selectionReport.rejected>0&&kept.some(s=>!s.src.gesture));
 const chosenH=sheet.H.slice(),chosenC=sheet.C.slice(),chosenPx=sheet.px.slice();sheet.clear();for(const s of kept)await play(sheet,s,params,{realtime:false});
 check('trial selection and restoration replay exactly',sheet.H.every((v,i)=>v===chosenH[i])&&sheet.C.every((v,i)=>v===chosenC[i])&&sheet.px.every((v,i)=>v===chosenPx[i]));
 const safeH=sheet.H.slice(),safeC=sheet.C.slice();const begin=sheet.begin;let calls=0;sheet.begin=function(...args){if(++calls===2)throw Error('Injected trial failure');return begin.apply(this,args)};
 let failed=false;try{await chooser.paint(sheet,stroke(60))}catch(e){failed=e.message==='Injected trial failure'}sheet.begin=begin;
 check('failed trial restores prior physical paint exactly',failed&&sheet.H.every((v,i)=>v===safeH[i])&&sheet.C.every((v,i)=>v===safeC[i]));
 for(let n=0;n<200&&document.querySelector('#lMax').value!=='4200';n++)await new Promise(r=>setTimeout(r,20));
 check('varied preset keeps wet overlap and 4200 budget',bench.params.overlap==='wet blend'&&document.querySelector('#lHand').selectedOptions[0].textContent.includes('varied wet gestures')&&document.querySelector('#lMax').value==='4200');
 sheet.destroy();old.destroy();return {checks,report,selectionReport};
 })()`);
 fs.writeFileSync('verification/palette-knife-v6/checks.json',JSON.stringify(r,null,2)+'\n');console.log(r);
}finally{await page.close()}

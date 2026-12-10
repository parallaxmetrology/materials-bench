import fs from 'node:fs';
import {open} from './headless.mjs';
const page=await open({query:'?knife-rounded=1#knife',log:true});
try {
 const r=await page.eval(`(async()=>{
 const {Knife}=await import('/media/knife.js'),{play}=await import('/bench/core.js');
 let code=await(await fetch('/verification/palette-knife-v4/before/media/knife.js')).text();
 code=code.replace('../bench/core.js',location.origin+'/bench/core.js').replace('./sheet2d.js',location.origin+'/media/sheet2d.js');
 const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));const Old=(await import(url)).Knife;URL.revokeObjectURL(url);
 const host=document.createElement('div'),a=new Knife(host,480,320),old=new Old(host,480,320),checks=[];
 const check=(name,ok)=>{if(!ok)throw Error(name);checks.push(name)};
 const params={mode:'paint',orientation:'follow stroke',angle:90,load:.8,pickup:.55};
 const stroke=(contact,size=22,count=2)=>({size,color:'#8f573f',params:{...params,contact},points:Array.from({length:count},(_,i)=>({x:150+90*i/(count-1),y:150,p:.65,t:100*i/(count-1)}))});
 for(const contact of ['face','edge','tip']){
  a.clear();old.clear();for(const s of [stroke(contact),{...stroke(contact,7),color:'#346355',points:[{x:180,y:120,p:.3,t:0},{x:180,y:190,p:.8,t:90}]}]){await play(a,s,params,{realtime:false});await play(old,s,params,{realtime:false})}
  check(contact+' remains pixel and paint identical to v3',a.H.every((v,i)=>v===old.H[i])&&a.C.every((v,i)=>v===old.C[i])&&a.px.every((v,i)=>v===old.px[i]));
 }
 a.clear();const s=stroke('rounded face');a.begin(s.points[0],s);const mass0=a.lanes.reduce((n,l)=>n+l.volume,0);a.move(s.points[1]);a.end();
 const mass=a.H.reduce((n,v)=>n+v,0)+a.lanes.reduce((n,l)=>n+l.volume,0);
 check('rounded blade conserves paint volume',Math.abs(mass-mass0)/mass0<1e-6);
 check('rounded paint stays finite and nonnegative',a.H.every(v=>Number.isFinite(v)&&v>=0));
 const sparse=a.H.slice();a.clear();await play(a,stroke('rounded face',22,81),params,{realtime:false});
 check('rounded contact is independent of event density',a.H.every((v,i)=>v===sparse[i]));
 const paint=Array.from(a.H).filter(v=>v>.05),range=Math.max(...paint)-Math.min(...paint);
 check('raised paint relief survives rounded contact',range>.6);
 a.clear();const bend=stroke('rounded face');a.begin(bend.points[0],bend);a.move(bend.points[1]);const angleBefore=Math.atan2(a.uy,a.ux);a.move({x:240,y:152,p:.65,t:110});const turn=Math.abs(Math.atan2(Math.sin(Math.atan2(a.uy,a.ux)-angleBefore),Math.cos(Math.atan2(a.uy,a.ux)-angleBefore)));a.end();
 check('rounded blade turns gradually at a path corner',turn>0&&turn<Math.PI/4);
 a.clear();const zero={...s,points:s.points.map(p=>({...p,p:0}))};await play(a,zero,params,{realtime:false});check('zero pressure leaves no paint',a.H.every(v=>v===0));
 // Same one-point contact: corners should be absent, center and ridge retained.
 const dab=contact=>({size:28,color:'#9e7050',params:{...params,orientation:'fixed',angle:0,contact},points:[{x:240,y:160,p:.8,t:0},{x:240,y:160,p:.8,t:1}]});
 const shapes={};
 for(const contact of ['face','rounded face']){
  a.clear();await play(a,dab(contact),params,{realtime:false});let corners=0,center=0;
  for(let y=155;y<165;y++)for(let x=215;x<265;x++){
   if(a.H[y*480+x]>.1){if(Math.abs(x-240)>20&&Math.abs(y-160)>3)corners++;else center++;}
  }
  shapes[contact]={corners,center};
 }
 check('rounded blade removes rectangular contact corners',shapes['rounded face'].corners<shapes.face.corners*.5&&shapes['rounded face'].center>100);
 const images={};
 for(const contact of ['face','rounded face']){
  a.clear();const strokes=[{color:'#758075',size:28,x:80,y:65,dx:110,dy:30},{color:'#c4a487',size:22,x:170,y:100,dx:90,dy:110},{color:'#ab7154',size:19,x:90,y:210,dx:170,dy:-85},{color:'#e2c5a3',size:14,x:290,y:65,dx:65,dy:160}];
  for(const s of strokes)await play(a,{...s,params:{...params,contact},points:Array.from({length:13},(_,i)=>({x:s.x+s.dx*i/12,y:s.y+s.dy*i/12+Math.sin(Math.PI*i/12)*12,p:.15+.65*Math.sin(Math.PI*i/12),t:i*12}))},params,{realtime:false});
  images[contact]=a.snapshot().toDataURL();
 }
 for(let i=0;i<200&&document.querySelector('#lMax').value!=='4200';i++)await new Promise(r=>setTimeout(r,20));
 check('rounded portrait preset selects correct contact and detail hand',bench.params.contact==='rounded face'&&document.querySelector('#lHand').selectedOptions[0].textContent.includes('fine edges')&&document.querySelector('#lMax').value==='4200');
 a.destroy();old.destroy();return {checks,paintVolumeRelativeError:Math.abs(mass-mass0)/mass0,reliefRange:range,shapes,images};
 })()`);
 for(const [name,url] of Object.entries(r.images))fs.writeFileSync('verification/palette-knife-v4/'+name.replace(' ','-')+'-marks.png',Buffer.from(url.split(',')[1],'base64'));delete r.images;
 fs.writeFileSync('verification/palette-knife-v4/checks.json',JSON.stringify(r,null,2));console.log(r);
}finally{await page.close()}

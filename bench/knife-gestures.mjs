// Coherent variations of a learned knife path. Small marks and strong picture
// edges retain their original geometry; no face/eye/mouth coordinates are used.
import {clamp,play} from './core.js';
import {fittedTarget} from './knife-detail.mjs';
const GESTURES=[
  {name:'press',width:1.18,length:.96,bow:.20,angle:-8,pressure:[.68,1.12,.78],load:1.08,pickup:.92},
  {name:'pull',width:.80,length:1,bow:-.25,angle:7,pressure:[1,.88,.48],load:.88,pickup:1.10},
  {name:'skim',width:1.04,length:.84,bow:.38,angle:-12,pressure:[.45,.80,.50],load:.74,pickup:1.20},
  {name:'sweep',width:.94,length:1,bow:-.40,angle:10,pressure:[.65,1.02,.60],load:1,pickup:.95},
];
function randomFor(stroke,seed){
  const a=stroke.points[0],b=stroke.points.at(-1);
  let h=(seed^Math.imul(Math.round(a.x*16),73856093)^Math.imul(Math.round(a.y*16),19349663)^Math.imul(Math.round(b.x*16),83492791)^Math.round(b.y*16))>>>0;
  return ()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296};
}
export function createKnifeGestures(pic,fit,{seed=11,params={}}={}) {
  const counts={},strengths=[],widthRatios=[],stats={considered:0,protected:0,small:0};
  const selected={},selectedStrengths=[],selectedWidths=[];
  let target=null,edgeWeights=null,trials=0,rejected=0,minGain=Infinity;
  function colour(x,y){const xx=clamp(Math.round((x-fit.ox)/fit.s),0,pic.W-1),yy=clamp(Math.round((y-fit.oy)/fit.s),0,pic.H-1),i=(yy*pic.W+xx)*4;return [pic.px[i],pic.px[i+1],pic.px[i+2]];}
  function contrast(points,size){
    let edge=0;
    for(let i=0;i<points.length;i+=Math.max(1,Math.floor(points.length/8))){
      const p=points[i],d=Math.max(2,Math.min(size*.7,8)),center=colour(p.x,p.y);
      for(const [dx,dy] of [[d,0],[0,d],[d*.7,d*.7],[d*.7,-d*.7]]){
        const a=colour(p.x-dx,p.y-dy),b=colour(p.x+dx,p.y+dy);
        // Opposite samples alone miss a dark crease between two light sides.
        // Inspect the center too, including diagonal features under the blade.
        for(const [c1,c2] of [[a,b],[a,center],[b,center]])
          edge=Math.max(edge,Math.hypot(...c1.map((v,c)=>v-c2[c]))/Math.sqrt(3));
      }
    }
    return edge;
  }
  function apply(s){
    if(s.size<=4||s.points.length<2||!s.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))) {stats.small++;return s;}
    stats.considered++;
    const strength=clamp((s.size-4)/4,0,1)*clamp((50-contrast(s.points,s.size))/38,0,1);
    if(strength<.08){stats.protected++;return s;}
    const rnd=randomFor(s,seed),g=GESTURES[Math.floor(rnd()*GESTURES.length)],phase=rnd()*Math.PI*2,side=rnd()<.5?-1:1;
    const L=[0];for(let i=1;i<s.points.length;i++)L.push(L[i-1]+Math.hypot(s.points[i].x-s.points[i-1].x,s.points[i].y-s.points[i-1].y));
    const total=L.at(-1);if(total<2){stats.protected++;return s;}
    const trim=(1-g.length)*strength,u0=trim*rnd(),u1=1-trim+u0;
    const n=Math.min(65,Math.max(17,s.points.length)),points=[];let j=0;
    for(let i=0;i<n;i++){
      const u=i/(n-1),d=(u0+(u1-u0)*u)*total;
      while(j<L.length-2&&L[j+1]<d)j++;
      const a=s.points[j],b=s.points[j+1],t=(d-L[j])/Math.max(1e-9,L[j+1]-L[j]);
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
      const bend=Math.sin(Math.PI*u)*s.size*g.bow*strength;
      const profile=u<.5?g.pressure[0]+(g.pressure[1]-g.pressure[0])*u*2:g.pressure[1]+(g.pressure[2]-g.pressure[1])*(u-.5)*2;
      points.push({x:a.x+dx*t-dy/len*bend,y:a.y+dy*t+dx/len*bend,p:clamp((a.p+(b.p-a.p)*t)*(1+strength*(profile-1)),.02,1),t:(s.points.at(-1).t-s.points[0].t)*u});
    }
    const size=s.size*(1+strength*(g.width-1));
    counts[g.name]=(counts[g.name]||0)+1;strengths.push(strength);widthRatios.push(size/s.size);
    return {...s,size,points,src:{...s.src,gesture:g.name,gestureStrength:strength,nominalSize:s.size},params:{...s.params,angle:(params.angle??90)+g.angle*strength,load:clamp((params.load??.8)*(1+strength*(g.load-1)),0,1),pickup:clamp((params.pickup??.55)*(1+strength*(g.pickup-1)),0,1),ridgePhase:phase*strength,ridgeSide:strength>.5?side:1}};
  }
  async function paint(sheet,original){
    const candidate=apply(original);
    if(candidate===original){await play(sheet,original,params,{realtime:false});return original;}
    sheet.flush();const w=sheet.w,h=sheet.h;
    if(!target){
      target=fittedTarget(pic,fit,w,h);edgeWeights=new Float32Array(w*h);edgeWeights.fill(1);
      for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
        const k=y*w+x,i=k*4;let e=0;
        for(let c=0;c<3;c++)e+=Math.abs(target[i+4+c]-target[i-4+c])+Math.abs(target[i+w*4+c]-target[i-w*4+c]);
        edgeWeights[k]=1+Math.min(3,e/100);
      }
    }
    const pts=[...original.points,...candidate.points],pad=Math.max(original.size,candidate.size)*1.5+5;
    const x0=Math.max(0,Math.floor(Math.min(...pts.map(p=>p.x))-pad)),x1=Math.min(w-1,Math.ceil(Math.max(...pts.map(p=>p.x))+pad));
    const y0=Math.max(0,Math.floor(Math.min(...pts.map(p=>p.y))-pad)),y1=Math.min(h-1,Math.ceil(Math.max(...pts.map(p=>p.y))+pad));
    const rw=x1-x0+1,rh=y1-y0+1,H=new Float32Array(rw*rh),C=new Float32Array(rw*rh*3);
    for(let y=0;y<rh;y++){H.set(sheet.H.subarray((y+y0)*w+x0,(y+y0)*w+x1+1),y*rw);C.set(sheet.C.subarray(((y+y0)*w+x0)*3,((y+y0)*w+x1+1)*3),y*rw*3);}
    function restore(){for(let y=0;y<rh;y++){sheet.H.set(H.subarray(y*rw,(y+1)*rw),(y+y0)*w+x0);sheet.C.set(C.subarray(y*rw*3,(y+1)*rw*3),((y+y0)*w+x0)*3);}sheet.mark(x0-2,y0-2,x1+2,y1+2);sheet.flush();}
    function loss(){
      let E=0;
      for(let y=Math.max(1,y0);y<=Math.min(h-2,y1);y++)for(let x=Math.max(1,x0);x<=Math.min(w-2,x1);x++){
        const k=y*w+x,i=k*4;
        for(let c=0;c<3;c++){
          E+=edgeWeights[k]*(sheet.px[i+c]-target[i+c])**2;
          for(const d of [4,w*4])E+=.65*((sheet.px[i+d+c]-sheet.px[i+c])-(target[i+d+c]-target[i+c]))**2;
        }
      }
      return E;
    }
    trials++;
    try{
      await play(sheet,original,params,{realtime:false});const baseLoss=loss();restore();
      await play(sheet,candidate,params,{realtime:false});const variedLoss=loss();
      if(variedLoss<=baseLoss){
        const name=candidate.src.gesture;selected[name]=(selected[name]||0)+1;selectedStrengths.push(candidate.src.gestureStrength);selectedWidths.push(candidate.size/original.size);minGain=Math.min(minGain,baseLoss-variedLoss);return candidate;
      }
      rejected++;restore();await play(sheet,original,params,{realtime:false});return original;
    }catch(e){restore();throw e;}
  }
  return {apply,paint,report:()=>{
    const ss=trials?selectedStrengths:strengths,ww=trials?selectedWidths:widthRatios;
    return {version:'knife-gestures-2',...stats,proposed:strengths.length,trials,rejected,varied:ss.length,families:trials?selected:counts,meanStrength:ss.reduce((a,b)=>a+b,0)/Math.max(1,ss.length),widthRatioRange:ww.length?[Math.min(...ww),Math.max(...ww)]:[],minAcceptedGain:Number.isFinite(minGain)?minGain:null,protection:'small marks unchanged; reference contrast guard; actual-render colour and edge loss cannot worsen versus the original stroke in its local context'};
  }};
}

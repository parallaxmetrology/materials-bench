// Fine knife work judged through the same height/pigment renderer as the sheet.
// No face coordinates, image overlays, or reconstructed artist hand motions.
import { Knife } from '../media/knife.js';
import { play, clamp, sleep } from './core.js';

export function fittedTarget(pic, fit, w, h) {
  const source = document.createElement('canvas'); source.width=pic.W; source.height=pic.H;
  const sg=source.getContext('2d'); sg.putImageData(new ImageData(new Uint8ClampedArray(pic.px),pic.W,pic.H),0,0);
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,w,h);g.imageSmoothingQuality='high';
  g.drawImage(source,fit.ox,fit.oy,pic.W*fit.s,pic.H*fit.s);
  return g.getImageData(0,0,w,h).data;
}

// Integer translation and a generous halo preserve the paint neighborhood,
// tooth phase and lighting. Floating point translation can differ by a pixel
// rounding unit; acceptance is therefore checked again on the full sheet.
export function copyPatch(sheet, patch, x0, y0) {
  patch.originX=x0;patch.originY=y0;
  for(let y=0;y<patch.h;y++) for(let x=0;x<patch.w;x++) {
    const k=y*patch.w+x, src=(y+y0)*sheet.w+x+x0;
    patch.H[k]=sheet.H[src];
    for(let c=0;c<3;c++)patch.C[k*3+c]=sheet.C[src*3+c];
  }
  patch.markAll();patch.flush();
}
export function renderStroke(sheet, stroke) {
  sheet.begin(stroke.points[0],stroke);
  for(const pt of stroke.points.slice(1))sheet.move(pt);
  sheet.end();
}

// colourDetail is used for a separate final correction pass. Keeping the
// original finishing first preserves existing feature structure and broad paint.
export async function finishKnife(sheet, pic, fit, {maxStrokes=1200, maxAttempts=maxStrokes*2, seed=11, colourDetail=false, cancelled=()=>false, say=()=>{}}={}) {
  const w=sheet.w,h=sheet.h,target=fittedTarget(pic,fit,w,h);
  sheet.flush();
  const host=document.createElement('div'), patch=new Knife(host,48,48);
  const grad=new Float32Array(w*h), angles=new Float32Array(w*h), fatigue=new Float32Array(w*h);
  const lum=k=>target[k*4]*.2126+target[k*4+1]*.7152+target[k*4+2]*.0722;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++) {
    const k=y*w+x,dx=lum(k+1)-lum(k-1),dy=lum(k+w)-lum(k-w);
    grad[k]=Math.hypot(dx,dy);
    if(colourDetail){
      const chroma=(q,c)=>target[q*4+c]-target[q*4+1];
      for(const c of [0,2])grad[k]=Math.max(grad[k],Math.hypot(chroma(k+1,c)-chroma(k-1,c),chroma(k+w,c)-chroma(k-w,c))*.8);
    }
    angles[k]=Math.atan2(dy,dx)+Math.PI/2;
  }
  const left=Math.max(24,Math.ceil(fit.ox)+3),right=Math.min(w-25,Math.floor(fit.ox+pic.W*fit.s)-3);
  const top=Math.max(24,Math.ceil(fit.oy)+3),bottom=Math.min(h-25,Math.floor(fit.oy+pic.H*fit.s)-3);
  const tiles=[],side=16;
  function update(t) {
    t.score=0;
    for(let y=t.y;y<Math.min(bottom,t.y+side);y++)for(let x=t.x;x<Math.min(right,t.x+side);x++) {
      const k=y*w+x,i=k*4;let e=0;
      for(let c=0;c<3;c++)e+=(target[i+c]-sheet.px[i+c])**2;
      // Opponent-colour residual finds small hue differences even at similar value.
      if(colourDetail){const dr=target[i]-sheet.px[i],dg=target[i+1]-sheet.px[i+1],db=target[i+2]-sheet.px[i+2];e+=2*((dr-dg)**2+(db-dg)**2);}
      const score=e*(1+Math.min(3,grad[k]/18))/(1+fatigue[k]*3);
      if(score>t.score){t.score=score;t.k=k;}
    }
  }
  for(let y=top;y<bottom;y+=side)for(let x=left;x<right;x+=side){const t={x,y};update(t);tiles.push(t);}
  let rng=seed>>>0;const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
  const strokes=[],gains=[],contacts={},widths=[];let attempts=0, trials=0,lastYield=performance.now();
  // Score every pixel of the patch's interior, including new ridges outside the
  // contact. Matching target colour gradients rewards eyes/creases generically.
  function loss(px,x0,y0) {
    let E=0;
    for(let y=2;y<46;y++)for(let x=2;x<46;x++) {
      const k=(y+y0)*w+x+x0,i=(y*48+x)*4,j=k*4,weight=1+Math.min(2,grad[k]/24);
      if(colourDetail){const dr=px[i]-target[j],dg=px[i+1]-target[j+1],db=px[i+2]-target[j+2];E+=2*weight*((dr-dg)**2+(db-dg)**2);}
      for(let c=0;c<3;c++) {
        E+=weight*(px[i+c]-target[j+c])**2;
        for(const [a,b] of [[4,4],[192,w*4]]) E+=(colourDetail?4:.65)*((px[i+a+c]-px[i+c])-(target[j+b+c]-target[j+c]))**2;
      }
    }
    return E;
  }
  try {
    while(strokes.length<maxStrokes && attempts<maxAttempts && !cancelled()) {
      attempts++;
      let tile=tiles[0];for(const t of tiles)if(t.score>tile.score)tile=t;
      if(!tile || tile.score<12)break;
      const k=tile.k,x=k%w+.5,y=Math.floor(k/w)+.5,x0=Math.floor(x)-24,y0=Math.floor(y)-24;
      copyPatch(sheet,patch,x0,y0);
      const H=patch.H.slice(),C=patch.C.slice(),before=loss(patch.px,x0,y0);
      let best=null,bestLoss=before;
      const angle=angles[k],j=k*4;
      const specs=[[.5,2,'tip'],[.8,5,'tip'],[1.3,9,'tip'],[2.1,12,'tip'],[3.2,15,'tip'],[.6,7,'edge'],[1.4,10,'edge'],[2.8,13,'edge']];
      const phase=random();
      // Mixing compensation can overshoot a small coloured feature; also trial
      // the unmodified reference colour, judged after real pigment transfer.
      for(let n=0;n<specs.length;n++)for(const compensation of (colourDetail ? [0,1,1.8] : [1,1.8])) {
        const [size,len,contact]=specs[n],a=angle+(n===0?phase*Math.PI:(n%3-1)*.28);
        const rgb=[0,1,2].map(c=>clamp(Math.round(target[j+c]+compensation*(target[j+c]-sheet.px[j+c])),0,255));
        const color='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
        const points=Array.from({length:7},(_,i)=>{
          const t=i/6-.5,bend=Math.sin((t+.5)*Math.PI)*len*.10*(n%2?1:-1);
          return {x:x+Math.cos(a)*len*t-Math.sin(a)*bend,y:y+Math.sin(a)*len*t+Math.cos(a)*bend,p:.08+.84*Math.sin(Math.PI*i/6),t:i*12};
        });
        const stroke={size,color,points,kind:'knife',src:{hand:'knife actual-render finishing',contact},params:{mode:'paint',orientation:'follow stroke',angle:90,contact,load:.8,pickup:.15}};
        patch.H.set(H);patch.C.set(C);patch.markAll();
        renderStroke(patch,{...stroke,points:points.map(p=>({...p,x:p.x-x0,y:p.y-y0}))});
        const E=loss(patch.px,x0,y0);trials++;
        if(E<bestLoss-1){bestLoss=E;best=stroke;}
      }
      for(let yy=-2;yy<=2;yy++)for(let xx=-2;xx<=2;xx++)fatigue[k+yy*w+xx]+=1;
      if(best) {
        await play(sheet,best,best.params,{realtime:false});
        copyPatch(sheet,patch,x0,y0);
        const actualLoss=loss(patch.px,x0,y0);
        if(actualLoss<before-1) {
          strokes.push(best);gains.push(before-actualLoss);widths.push(best.size*2);contacts[best.params.contact]=(contacts[best.params.contact]||0)+1;
        } else {
          // Restore physical state, not a painted screenshot, on a failed trial.
          for(let yy=0;yy<48;yy++)for(let xx=0;xx<48;xx++) {
            const a=yy*48+xx,b=(yy+y0)*w+xx+x0;sheet.H[b]=H[a];
            for(let c=0;c<3;c++)sheet.C[b*3+c]=C[a*3+c];
          }
          sheet.mark(x0-1,y0-1,x0+48,y0+48);sheet.flush();
        }
      }
      for(const t of tiles)if(Math.abs(t.x-x)<40&&Math.abs(t.y-y)<40)update(t);
      if(performance.now()-lastYield>35){say(`fine knife work: ${strokes.length} strokes kept, ${attempts} places considered…`);await sleep(0);lastYield=performance.now();}
    }
  } finally {patch.destroy();}
  return {strokes,report:{version:colourDetail?'knife-colour-detail-1':'knife-precision-1',accepted:strokes.length,attempts,trials,contacts,widthRange:widths.length?[Math.min(...widths),Math.max(...widths)]:[],meanWidth:widths.reduce((a,b)=>a+b,0)/Math.max(1,widths.length),minAcceptedGain:gains.length?Math.min(...gains):0,objective:colourDetail?'weighted RGB, opponent-colour and colour-gradient squared error, actual height/pigment renderer':'weighted RGB plus colour-gradient squared error, actual height/pigment renderer',colour:'local target with measured-error compensation',stopped:cancelled()}};
}

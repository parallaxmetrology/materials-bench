// Reconstruct actual paint heights from saved strokes, including fine contacts.
import fs from 'node:fs';
import {open} from './headless.mjs';
const out='verification/palette-knife-v5',page=await open();
try {
 const results=[];
 for(const key of ['portrait','nga-portrait'])for(const variant of ['previous','blended']){
  const source=variant==='previous'?'/verification/palette-knife-v4/evaluation/'+key+'-rounded.strokes.json':'/'+out+'/evaluation/'+key+'-blended.strokes.json';
  const r=await page.eval(`(async()=>{
   const {Knife}=await import('/media/knife.js'),{play}=await import('/bench/core.js'),{pictureFrom,fitTo}=await import('/bench/learned.js');
   const strokes=await(await fetch(${JSON.stringify(source)})).json(),host=document.createElement('div'),sheet=new Knife(host,960,640);
   let i=0;for(const s of strokes){await play(sheet,s,{}, {realtime:false});if(++i%100===0)await new Promise(r=>setTimeout(r,0));}
   const pic=await pictureFrom('/learned/colour/knife-${key}.png',700),fit=fitTo(pic.W,pic.H);
   const x0=Math.round(fit.ox),y0=Math.round(fit.oy),w=Math.round(pic.W*fit.s),h=Math.round(pic.H*fit.s),H=sheet.H;
   const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(sheet.snapshot(),x0,y0,w,h,0,0,w,h);const png=c.toDataURL();
   const a=g.createImageData(w,h),values=[];let grad2=0,gradN=0,bgGrad2=0,bgN=0;const box='${key}'==='portrait'?[.04,.10,.29,.48]:[.68,.14,.95,.55];
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=(y+y0)*960+x+x0,j=(y*w+x)*4,value=255*(1-Math.exp(-H[k]*.65));a.data[j]=a.data[j+1]=a.data[j+2]=value;a.data[j+3]=255;
    if(H[k]>.05&&x>3&&x<w-4&&y>3&&y<h-4){values.push(H[k]);grad2+=(H[k+1]-H[k])**2+(H[k+960]-H[k])**2;gradN+=2;if(x/w>box[0]&&x/w<box[2]&&y/h>box[1]&&y/h<box[3]){bgGrad2+=(H[k+1]-H[k])**2+(H[k+960]-H[k])**2;bgN+=2;}}
   }
   values.sort((a,b)=>a-b);g.putImageData(a,0,0);const height=c.toDataURL();sheet.destroy();
   return {png,height,paintedPixels:values.length,meanHeight:values.reduce((a,b)=>a+b,0)/values.length,p95Height:values[Math.floor(values.length*.95)],rmsHeightGradient:Math.sqrt(grad2/gradN),backgroundRmsHeightGradient:Math.sqrt(bgGrad2/bgN),strokes:strokes.length};
  })()`);
  fs.writeFileSync(out+'/'+key+'-'+variant+'.replay.png',Buffer.from(r.png.split(',')[1],'base64'));fs.writeFileSync(out+'/'+key+'-'+variant+'.height.png',Buffer.from(r.height.split(',')[1],'base64'));delete r.png;delete r.height;
  results.push({work:key,variant,...r});console.log({work:key,variant,...r});
 }
 fs.writeFileSync(out+'/relief.json',JSON.stringify(results,null,2)+'\n');
}finally{await page.close()}

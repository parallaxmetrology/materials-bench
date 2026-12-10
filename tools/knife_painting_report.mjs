import fs from 'node:fs';
import { open } from './headless.mjs';
const out=new URL('../verification/palette-knife-painting/',import.meta.url);
const page=await open({query:'#knife'});
try {
 const png=await page.eval(`(async()=>{
  const load=src=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=src;});
  const c=document.createElement('canvas');c.width=1280;c.height=820;
  const g=c.getContext('2d');g.fillStyle='#f3f0e9';g.fillRect(0,0,c.width,c.height);
  g.fillStyle='#282721';g.font='600 23px system-ui';
  ['Reference painting','First blade version','Refined blade'].forEach((s,i)=>g.fillText(s,20+i*425,38));
  const rows=[['cezanne','Cézanne · Still Life with Apples and a Pot of Primroses'],['gauguin','Gauguin · Vision after the Sermon']];
  for(let r=0;r<2;r++){
   const [key,title]=rows[r],y=74+r*365;
   g.font='16px system-ui';g.fillStyle='#555149';g.fillText(title,20,y-10);
   const sources=['/learned/colour/'+key+'.jpg','/verification/palette-knife-painting/v1/'+key+'-v1.png','/verification/palette-knife-painting/v2/'+key+'-v2.png'];
   for(let k=0;k<3;k++){const im=await load(sources[k]);g.drawImage(im,20+k*425,y,405,320);}
  }
  g.font='15px system-ui';g.fillStyle='#555149';g.fillText('1,200 Hokusai-hand strokes each · same seed and settings; refined version also follows stroke direction',20,804);
  return c.toDataURL();
 })()`);
 fs.writeFileSync(new URL('painting-comparison.png',out),Buffer.from(png.split(',')[1],'base64'));
} finally {await page.close();}

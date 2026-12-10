// Replay one saved painting's identical paths/colours through a selected renderer.
import fs from 'node:fs';
import path from 'node:path';
import { open } from './headless.mjs';
const [stem, variant, out] = process.argv.slice(2);
if (!stem || !variant || !out) throw Error('usage: node tools/knife_painting_replay.mjs cezanne legacy|current|v1 output-folder');
fs.mkdirSync(out, { recursive: true });
const page = await open({ query: '#knife' });
try {
  const r = await page.eval(`(async () => {
    const {play} = await import('/bench/core.js');
    const {pictureFrom,fitTo,versusHand} = await import('/bench/learned.js');
    let medium;
    if (${JSON.stringify(variant)}==='legacy') medium=(await import('/media/oil.js')).legacyKnife;
    else if (${JSON.stringify(variant)}==='v1') {
      let code=await (await fetch('/verification/palette-knife-painting/knife-v1.js')).text();
      code=code.replace('../bench/core.js',location.origin+'/bench/core.js').replace('./sheet2d.js',location.origin+'/media/sheet2d.js');
      const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      medium=(await import(url)).knife; URL.revokeObjectURL(url);
    } else medium=(await import('/media/knife.js')).knife;
    const strokes=await (await fetch('/verification/palette-knife-painting/v1/${stem}-v1.strokes.json')).json();
    const host=document.createElement('div');document.body.appendChild(host);
    const inst=await medium.create(host,{w:960,h:640});
    const t0=performance.now(); let i=0;
    for(const s of strokes) { await play(inst,s,{}, {realtime:!!medium.needsTime}); if (++i%100===0) console.log('stroke',i); }
    await inst.settle(3000);
    const picture=await pictureFrom('/learned/colour/${stem}.jpg',700), fit=fitTo(picture.W,picture.H);
    const image=inst.snapshot(), crop=document.createElement('canvas');
    crop.width=Math.round(picture.W*fit.s);crop.height=Math.round(picture.H*fit.s);
    crop.getContext('2d').drawImage(image,Math.round(fit.ox),Math.round(fit.oy),crop.width,crop.height,0,0,crop.width,crop.height);
    const report={variant:${JSON.stringify(variant)},strokes:strokes.length,seconds:(performance.now()-t0)/1000,vsPicture:versusHand(image,picture,fit),png:crop.toDataURL()};
    if(inst.H) { const h=Array.from(inst.H).filter(x=>x>0).sort((a,b)=>a-b);report.height={max:h.at(-1),p95:h[Math.floor(h.length*.95)]}; }
    inst.destroy();host.remove();return report;
  })()`);
  fs.writeFileSync(path.join(out,`${stem}-${variant}.png`),Buffer.from(r.png.split(',')[1],'base64'));delete r.png;
  fs.writeFileSync(path.join(out,`${stem}-${variant}.json`),JSON.stringify(r,null,2)+'\n');console.log(r);
} finally {await page.close();}

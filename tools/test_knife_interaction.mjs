import fs from 'node:fs';
import { open } from './headless.mjs';
const page = await open({ query: '#knife' });
const rows = [];
try {
  await page.eval(`(async () => { while (!bench?.inst || bench.busy) await new Promise(r=>setTimeout(r,25)); return true; })()`);
  for (const mobile of [false, true]) {
    if (mobile) {
      await page.send('Emulation.setDeviceMetricsOverride', { width:390,height:844,deviceScaleFactor:1,mobile:true });
      await page.send('Emulation.setTouchEmulationEnabled', { enabled:true });
    }
    const box = await page.eval(`(async () => {
      document.getElementById('clear').click(); document.getElementById('pmode').value='fixed';
      document.getElementById('input').scrollIntoView({block:'center'});
      await new Promise(r=>setTimeout(r,100));
      const r=document.getElementById('input').getBoundingClientRect();
      return {x:r.x,y:r.y,w:r.width,h:r.height,n:bench.receipts.length};
    })()`);
    const x0 = box.x + box.w * .2, x1 = box.x + box.w * .7, y = box.y + box.h * .5;
    if (mobile) await page.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x0,y}]});
    else await page.send('Input.dispatchMouseEvent',{type:'mousePressed',x:x0,y,button:'left',clickCount:1});
    for(let i=1;i<=20;i++) {
      const x=x0+(x1-x0)*i/20;
      if (mobile) await page.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
      else await page.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'left',buttons:1});
    }
    if (mobile) await page.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x1,y,button:'left',clickCount:1});
    const row = await page.eval(`(async () => {
      for(let n=0;n<100 && bench.receipts.length<=${box.n};n++) await new Promise(r=>setTimeout(r,20));
      const r=bench.receipts.at(-1);
      if (bench.receipts.length<=${box.n} || !r?.did.changed_px || r.medium!=='knife') throw Error('Direct drawing did not record a knife stroke');
      if (Math.abs(r.asked.length_px-480)>5) throw Error('Pointer mapping changed document coordinates');
      return {changed:r.did.changed_px,length:r.asked.length_px,points:r.asked.points};
    })()`);
    rows.push({input:mobile?'touch':'mouse',...row});
  }
  for (const id of ['oil','acrylic']) {
    const result = await page.eval(`(async () => {
      document.querySelector('#mediaList button[data-id="${id}"]').click();
      while(bench.busy) await new Promise(r=>setTimeout(r,25));
      if (bench.inst?.constructor.name!=='Oil') throw Error('Existing paint engine changed');
      return {medium:bench.medium.id,engine:bench.inst.constructor.name,controls:Object.keys(bench.params)};
    })()`);
    rows.push(result);
  }
  fs.writeFileSync(new URL('../verification/palette-knife/interaction-checks.json', import.meta.url), JSON.stringify(rows,null,2)+'\n');
  console.log(JSON.stringify(rows,null,2));
} finally { await page.close(); }

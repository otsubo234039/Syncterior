import { test, expect } from './fixtures/test.js';
import { openImageImport } from './fixtures/workspace.js';
import { editDrawing, pickEditPoint } from './fixtures/plan-edit.js';

async function importJapanesePlan(page, rotation = 0) {
  const png = await page.evaluate(rotation => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 400;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0,0,640,400);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 6; ctx.strokeRect(25,25,590,350);
    ctx.beginPath(); ctx.moveTo(320,25); ctx.lineTo(320,375); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.font = '28px sans-serif';
    ctx.save(); ctx.translate(170,170); ctx.rotate(rotation * Math.PI / 180); ctx.fillText('洋室',0,0); ctx.fillText('6.0帖',0,40); ctx.restore();
    ctx.fillText('LDK',470,170); return c.toDataURL('image/png').split(',')[1];
  }, rotation);
  await openImageImport(page);
  await page.getByLabel('間取り画像',{exact:true}).setInputFiles({name:'japanese.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(page.getByRole('status').filter({hasText:'解析できました。サイズを合わせてください。'})).toBeVisible();
  await page.getByRole('button',{name:'図面へ変換',exact:true}).click();
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
}

async function selectLeftRoom(page) {
  await page.getByRole('button',{name:'輪郭を描き直す',exact:true}).click();
  const [w,d] = await editDrawing(page).locator('image').evaluate(node=>[Number(node.getAttribute('width')),Number(node.getAttribute('height'))]);
  for (const [x,y] of [[.05,.07],[.49,.07],[.49,.93],[.05,.93]]) await pickEditPoint(page,[x*w,y*d]);
}

async function chooseSide(page, side) {
  const resume=page.getByRole('button',{name:'候補から選ぶ',exact:true});
  if(await resume.count())await resume.click();
  await expect(page.getByRole('button',{name:'部屋候補1を選択',exact:true})).toBeVisible();
  const index=await page.locator('.drawing-room-candidate').evaluateAll((nodes,side)=>{
    const width=Number(nodes[0].ownerSVGElement.querySelector('image').getAttribute('width'));
    return nodes.findIndex(node=>{
      const xs=node.querySelector('polygon').getAttribute('points').split(' ').map(p=>Number(p.split(',')[0]));
      const center=(Math.min(...xs)+Math.max(...xs))/2;
      return side==='left' ? center<width/2 : center>width/2;
    });
  },side);
  expect(index).toBeGreaterThanOrEqual(0);
  await page.getByRole('button',{name:`部屋候補${index+1}を選択`,exact:true}).click();
}

test('部屋を選ぶと室名候補を表示し、押して入力・選び直し・キャッシュ・手入力の保護と保存を保つ',async({page},info)=>{
  await page.addInitScript(()=>{
    const Native=window.Worker;window.__ocrWorkerCount=0;
    window.__ocrRaw=[];
    window.Worker=class extends Native {constructor(url,options){
      super(url,options);const id=String(url).includes('worker.min-') ? ++window.__ocrWorkerCount : 0;
      this.addEventListener('message',({data})=>{
        if(id && data.action==='recognize' && data.status==='resolve')window.__ocrRaw.push({worker:id,lines:(data.data.blocks??[]).flatMap(b=>(b.paragraphs??[]).flatMap(p=>(p.lines??[]).map(l=>({text:l.text,confidence:l.confidence,bbox:l.bbox}))))});
      });
    }};
  });
  await page.goto('/planner'); await importJapanesePlan(page);
  const external=[];
  page.on('request',request=>{if(!request.url().startsWith('http://127.0.0.1:4173/') && !request.url().startsWith('data:')) external.push(request.url());});
  const input=page.getByLabel('室名',{exact:true});
  const suggestion=name=>page.getByRole('button',{name:`室名候補「${name}」を入力`,exact:true});
  await chooseSide(page,'left');await expect(suggestion('洋室')).toBeVisible();await expect(input).toBeEmpty();await suggestion('洋室').click();await expect(input).toHaveValue('洋室');
  await chooseSide(page,'right');await expect(suggestion('LDK')).toBeVisible();await expect(input).toHaveValue('洋室');await suggestion('LDK').click();await expect(input).toHaveValue('LDK');
  await chooseSide(page,'left');await expect(suggestion('洋室')).toBeVisible();await expect(input).toHaveValue('LDK');
  expect(await page.evaluate(()=>window.__ocrWorkerCount)).toBe(2);
  await expect(page.getByRole('button',{name:'画像から室名候補を読む',exact:true})).toHaveCount(0);
  await input.fill('洋室A');await chooseSide(page,'right');await expect(suggestion('LDK')).toBeVisible();await expect(input).toHaveValue('洋室A');
  await chooseSide(page,'left');await expect(input).toHaveValue('洋室A');
  await info.attach('部屋の登録と室名候補',{body:await page.getByRole('region',{name:'図面モード',exact:true}).screenshot({path:info.outputPath('room-registration.png')}),contentType:'image/png'});
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();
  await page.getByRole('button',{name:'図面を保存',exact:true}).click();
  const saved=await page.evaluate(()=>localStorage.getItem('syncterior.drawing'));
  expect(JSON.parse(saved).plan.annotations.rooms[0].name).toBe('洋室A');
  expect(saved).not.toMatch(/confidence|roomCandidates|pixels|center|words/);
  expect(external).toEqual([]);
});

test('回転した室名も候補で表示し、利用者が修正・空欄にした名前を自動で戻さない',async({page})=>{
  await page.goto('/planner'); await importJapanesePlan(page,90); await selectLeftRoom(page);
  const input=page.getByLabel('室名',{exact:true});await expect(page.getByRole('button',{name:'室名候補「洋室」を入力',exact:true})).toBeVisible();await expect(input).toBeEmpty();
  await input.fill('自由な室名');await chooseSide(page,'right');await expect(input).toHaveValue('自由な室名');
  await input.clear();await chooseSide(page,'left');await expect(input).toBeEmpty();await expect(input).toHaveAttribute('aria-busy','false');
});

test('中止・読取中の手入力・ツール切替・画像差替え後の遅延OCR結果を入力へ適用しない',async({page})=>{
  await page.addInitScript(()=>{
    const Native=window.Worker;window.__ocrJobs=[];
    window.Worker=class extends Native {
      constructor(url,options){super(url,options);if(String(url).includes('worker.min-')) window.__ocrJobs.push(this);}
      postMessage(data){if(window.__ocrJobs.includes(this)){this.__job=data;return;}super.postMessage(data);}
    };
  });
  await page.goto('/planner'); await importJapanesePlan(page);
  const start=()=>page.getByRole('button',{name:'部屋候補1を選択',exact:true}).click();
  const pending=count=>expect.poll(()=>page.evaluate(()=>window.__ocrJobs.length)).toBe(count);
  const deliver=()=>page.evaluate(()=>window.__ocrJobs.forEach(worker=>worker.onmessage?.({data:{...worker.__job,status:'resolve',data:{blocks:[]}}})));
  await start(); await pending(1);await page.getByRole('button',{name:'室名の読み取りを中止',exact:true}).click();await deliver();
  await expect(page.getByLabel('室名',{exact:true})).toBeEmpty();
  await start();await pending(2);await page.getByLabel('室名',{exact:true}).fill('読み取り中に手入力');await deliver();
  await expect(page.getByLabel('室名',{exact:true})).toHaveValue('読み取り中に手入力');
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();await start();await pending(3);
  await page.getByRole('button',{name:'壁を追加',exact:true}).click();await deliver();
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  await expect(page.getByRole('button',{name:'室名の読み取りを中止',exact:true})).toHaveCount(0);
  await start();await pending(4);await importJapanesePlan(page);await deliver();
  await expect(page.getByRole('button',{name:'室名の読み取りを中止',exact:true})).toHaveCount(0);
  await expect(page.getByLabel('室名',{exact:true})).toBeEmpty();
});

test.afterEach(async({page},info)=>{
  if(info.status===info.expectedStatus)return;
  const raw=await page.evaluate(()=>window.__ocrRaw??[]);
  await info.attach('失敗時のOCR文字列',{body:JSON.stringify(raw),contentType:'application/json'});
  console.log(`自動室名OCRの調査: ${JSON.stringify(raw)}`);
});

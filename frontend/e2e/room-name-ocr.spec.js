import { test, expect } from './fixtures/test.js';
import { openImageImport, finishDrawingReplacement, acceptChange } from './fixtures/workspace.js';
import { editDrawing, pickEditPoint } from './fixtures/plan-edit.js';
import { trackRoomNameOcr,ocrCalls,replyRoomNameOcr } from './fixtures/room-name-ocr.js';

async function importJapanesePlan(page, rotation = 0, convert = true, replacing = false) {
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
  if (!convert) return;
  await page.getByRole('button',{name:'図面へ変換',exact:true}).click();
  await finishDrawingReplacement(page);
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

test('部屋を選ぶと部屋名候補を表示し、押して入力・選び直し・キャッシュ・手入力の保護と保存を保つ',async({page},info)=>{
  await trackRoomNameOcr(page,{hold:true});
  await page.goto('/planner');
  await importJapanesePlan(page,0,false);
  await expect.poll(()=>ocrCalls(page,'init')).toBe(1);
  await replyRoomNameOcr(page,'init');
  await expect.poll(()=>ocrCalls(page,'predict')).toBe(1);
  await replyRoomNameOcr(page,'predict',{words:[{name:'洋室',x:.25,y:.4},{name:'LDK',x:.75,y:.4}]});
  await page.getByRole('button',{name:'図面へ変換',exact:true}).click();
  await finishDrawingReplacement(page);
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  const external=[];
  page.on('request',request=>{if(!request.url().startsWith('http://127.0.0.1:4173/') && !request.url().startsWith('data:')) external.push(request.url());});
  await page.evaluate(()=>{
    const begin=event=>{
      if(!event.target.closest('.drawing-room-candidate'))return;
      document.removeEventListener('pointerdown',begin,true);const start=performance.now();
      const observer=new MutationObserver(()=>{
        if(!document.querySelector('[aria-label="部屋名候補「洋室」を入力"]'))return;
        observer.disconnect();requestAnimationFrame(()=>window.__cachedRoomNameMs=performance.now()-start);
      });observer.observe(document.body,{subtree:true,childList:true});
    };document.addEventListener('pointerdown',begin,true);
  });
  const input=page.getByLabel('部屋名',{exact:true});
  const suggestion=name=>page.getByRole('button',{name:`部屋名候補「${name}」を入力`,exact:true});
  await chooseSide(page,'left');await expect(suggestion('洋室')).toBeVisible();await expect(input).toBeEmpty();await suggestion('洋室').click();await expect(input).toHaveValue('洋室');await expect(input).toBeFocused();await expect(input).toHaveJSProperty('selectionStart',2);
  const latency=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(window.__cachedRoomNameMs))));
  await info.attach('準備済み候補の選択から次フレームまで',{body:JSON.stringify({project:info.project.name,milliseconds:latency}),contentType:'application/json'});
  console.log(`部屋名キャッシュ選択 ${info.project.name}: ${latency.toFixed(1)}ms`);
  await chooseSide(page,'right');await expect(suggestion('LDK')).toBeVisible();await expect(input).toHaveValue('洋室');await suggestion('LDK').click();await expect(input).toHaveValue('LDK');await expect(input).toBeFocused();await expect(input).toHaveJSProperty('selectionStart',3);
  await chooseSide(page,'left');await expect(suggestion('洋室')).toBeVisible();await expect(input).toHaveValue('LDK');
  expect(await page.evaluate(()=>window.__roomOcr.workers.length)).toBe(1);
  expect(await ocrCalls(page,'predict')).toBe(1);
  await expect(page.getByRole('button',{name:'画像から部屋名候補を読む',exact:true})).toHaveCount(0);
  await input.fill('洋室A');await chooseSide(page,'right');await expect(suggestion('LDK')).toBeVisible();await expect(input).toHaveValue('洋室A');
  await chooseSide(page,'left');await expect(input).toHaveValue('洋室A');
  await input.clear();await chooseSide(page,'right');await expect(input).toBeEmpty();
  await chooseSide(page,'left');await expect(input).toBeEmpty();await input.fill('洋室A');
  await info.attach('部屋の登録と部屋名候補',{body:await page.getByRole('region',{name:'図面モード',exact:true}).screenshot({path:info.outputPath('room-registration.png')}),contentType:'image/png'});
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();
  await page.getByRole('button',{name:'図面を保存',exact:true}).click();
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();await chooseSide(page,'right');
  await expect(suggestion('LDK')).toBeVisible();expect(await ocrCalls(page,'predict')).toBe(1);
  const saved=await page.evaluate(()=>localStorage.getItem('syncterior.drawing'));
  expect(JSON.parse(saved).plan.annotations.rooms[0].name).toBe('洋室A');
  expect(saved).not.toMatch(/confidence|roomCandidates|pixels|center|words/);
  expect(external).toEqual([]);
});

test('回転した部屋名も候補で表示し、利用者が修正・空欄にした名前を自動で戻さない',{tag:['@quality','@quality-only']},async({page})=>{
  await page.goto('/planner'); await importJapanesePlan(page,90); await selectLeftRoom(page);
  const input=page.getByLabel('部屋名',{exact:true});await expect(page.getByRole('button',{name:'部屋名候補「洋室」を入力',exact:true})).toBeVisible();await expect(input).toBeEmpty();
  await input.fill('自由な部屋名');await chooseSide(page,'right');await expect(input).toHaveValue('自由な部屋名');
  await input.clear();await chooseSide(page,'left');await expect(input).toBeEmpty();await expect(input).toHaveAttribute('aria-busy','false');
});

test('先読み未完了でも手入力・登録を続け、後着した候補は入力やボタン位置を変えない',async({page})=>{
  await trackRoomNameOcr(page,{hold:true});await page.goto('/planner');await importJapanesePlan(page);
  await expect.poll(()=>ocrCalls(page,'init')).toBe(1);
  await chooseSide(page,'left');await page.getByLabel('部屋名',{exact:true}).fill('先に登録した部屋');
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();await expect(editDrawing(page).getByText('先に登録した部屋',{exact:true})).toBeVisible();
  await replyRoomNameOcr(page,'init');await expect.poll(()=>ocrCalls(page,'predict')).toBe(1);
  await chooseSide(page,'right');const input=page.getByLabel('部屋名',{exact:true});await input.fill('手入力の名前');
  const before=await page.getByRole('button',{name:'この部屋を登録',exact:true}).boundingBox();
  await replyRoomNameOcr(page,'predict',{words:[{name:'LDK',x:.75,y:.4}]});
  const suggestion=page.getByRole('button',{name:'部屋名候補「LDK」を入力',exact:true});await expect(suggestion).toBeVisible();await expect(input).toHaveValue('手入力の名前');
  const after=await page.getByRole('button',{name:'この部屋を登録',exact:true}).boundingBox();expect(Math.abs(after.y-before.y)).toBeLessThan(2);
  await suggestion.click();await expect(input).toHaveValue('LDK');
});

test('画像差替え・3D切替・中止の後に古いWorker結果を混ぜず、同じ画像の完成済み候補を再利用する',async({page})=>{
  await trackRoomNameOcr(page,{hold:true});await page.goto('/planner');await importJapanesePlan(page);
  await expect.poll(()=>ocrCalls(page,'init')).toBe(1);await chooseSide(page,'left');
  await page.getByRole('button',{name:'部屋名の読み取りを中止',exact:true}).click();await replyRoomNameOcr(page,'init');
  await expect(page.getByLabel('部屋名',{exact:true})).toBeEmpty();expect(await page.evaluate(()=>window.__roomOcr.workers[0].__ended)).toBe(true);
  await chooseSide(page,'right');await expect.poll(()=>ocrCalls(page,'init')).toBe(2);
  await page.getByRole('button',{name:'3D・家具配置',exact:true}).click();await replyRoomNameOcr(page,'init',{index:1});
  expect(await page.evaluate(()=>window.__roomOcr.workers[1].__ended)).toBe(true);
  await page.getByRole('button',{name:'図面モード',exact:true}).click();
  await expect.poll(()=>ocrCalls(page,'init')).toBe(3);await replyRoomNameOcr(page,'init',{index:2});await expect.poll(()=>ocrCalls(page,'predict')).toBe(1);
  await importJapanesePlan(page,0,true,true);await expect.poll(()=>ocrCalls(page,'init')).toBe(4);
  await replyRoomNameOcr(page,'predict',{words:[{name:'寝室',x:.25,y:.4}]});await expect(page.getByRole('button',{name:'部屋名候補「寝室」を入力',exact:true})).toHaveCount(0);
  await replyRoomNameOcr(page,'init',{index:3});await expect.poll(()=>ocrCalls(page,'predict')).toBe(2);
  await replyRoomNameOcr(page,'predict',{index:1,words:[{name:'洋室',x:.25,y:.4},{name:'LDK',x:.75,y:.4}]});
  await chooseSide(page,'left');await expect(page.getByRole('button',{name:'部屋名候補「洋室」を入力',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'3D・家具配置',exact:true}).click();await page.getByRole('button',{name:'図面モード',exact:true}).click();
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();await chooseSide(page,'right');await expect(page.getByRole('button',{name:'部屋名候補「LDK」を入力',exact:true})).toBeVisible();
  expect(await ocrCalls(page,'init')).toBe(4);
});

test('図面へ変換する前に3Dへ切り替えた画像は破棄し、戻っても先読みを再開しない',async({page})=>{
  await trackRoomNameOcr(page,{hold:true});await page.goto('/planner');await importJapanesePlan(page,0,false);
  await expect.poll(()=>ocrCalls(page,'init')).toBe(1);
  await page.getByRole('button',{name:'3D・家具配置',exact:true}).click();
  await acceptChange(page, '取り込みを中止して移動');
  await replyRoomNameOcr(page,'init');
  expect(await page.evaluate(()=>window.__roomOcr.workers[0].__ended)).toBe(true);
  await page.getByRole('button',{name:'図面モード',exact:true}).click();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('ワンルーム');
  await expect(page.getByRole('group',{name:'壁候補と計測区間の図',exact:true})).toHaveCount(0);
  expect(await ocrCalls(page,'init')).toBe(1);
});

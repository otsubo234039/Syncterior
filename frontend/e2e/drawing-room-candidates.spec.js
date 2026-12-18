import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { test, expect } from './fixtures/test.js';
import { acceptChange, finishDrawingReplacement } from './fixtures/workspace.js';
import { editablePlan, editDrawing, pickEditPoint, importDrawingImage } from './fixtures/plan-edit.js';
import { readFileSync } from 'node:fs';

const points=[[.5,.5],[7.5,.5],[7.5,5.5],[.5,5.5]];
const plan={...editablePlan,walls:points.map((start,i)=>({id:`wall-${i}`,start,end:points[(i+1)%4],openings:[]}))};
const candidates=page=>page.getByRole('form',{name:'部屋の登録',exact:true});
const detect=async page=>{
  const tool=page.getByRole('button',{name:'部屋を登録',exact:true});
  if(await tool.getAttribute('aria-pressed') !== 'true') await tool.click();
  else await page.getByRole('button',{name:'候補を再検出',exact:true}).click();
};
const candidateSelect=page=>page.getByRole('combobox',{name:'部屋候補',exact:true});
const firstOption=page=>candidateSelect(page).locator('option').nth(1);

test('扉付きの報告図面でLDKの候補を選択・登録でき、壁と扉を保持する',async({page},info)=>{
  const source=JSON.parse(readFileSync(new URL('./fixtures/floor-plans/issue-158-plan.json',import.meta.url),'utf8'));
  await page.addInitScript(plan=>localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan})),source);
  await page.goto('/planner');await detect(page);
  await expect(candidateSelect(page)).toHaveAttribute('aria-busy','false');
  const readOutlines=()=>editDrawing(page).getByRole('button',{name:/^部屋候補\d+を選択$/}).evaluateAll(nodes=>nodes.map(node=>({
    label:node.getAttribute('aria-label'),
    points:node.querySelector('polygon').getAttribute('points').split(' ').map(point=>point.split(',').map(Number)),
  })));
  // busy=falseは検出開始前にも成立するため、実際の候補が届くまで待つ。
  await expect.poll(async()=> (await readOutlines()).filter(candidate=>candidate.points.every(([,y])=>y>11.5)).length).toBe(1);
  const ldk=(await readOutlines()).filter(candidate=>candidate.points.every(([,y])=>y>11.5));
  expect(ldk).toHaveLength(1);
  await pickEditPoint(page,[6,13]);
  await expect(page.getByRole('button',{name:ldk[0].label,exact:true})).toHaveAttribute('aria-pressed','true');
  await info.attach('報告図面のLDK候補',{body:await editDrawing(page).screenshot(),contentType:'image/png'});
  await page.getByLabel('部屋名',{exact:true}).fill('LDK');
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();
  await expect(editDrawing(page).getByText('LDK',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'図面を保存',exact:true}).click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('syncterior.drawing')).plan);
  expect(saved.walls).toEqual(source.walls);
  expect(saved.floors).toEqual(source.floors);
  expect(saved.annotations.rooms).toHaveLength(1);
  expect(saved.annotations.rooms[0].points).toEqual(ldk[0].points);
});

test('壁候補の検出・再実行・取消は保存を変えず、選択した輪郭を修正・記録・Undoできる',async({page})=>{
  await page.addInitScript(plan=>localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan})),plan);
  await page.goto('/planner');
  const before=await page.evaluate(()=>localStorage.getItem('syncterior.drawing'));
  await detect(page);
  const use=firstOption(page);
  await expect(use).toHaveCount(1);
  await page.getByRole('button',{name:'部屋候補を閉じる',exact:true}).click();await expect(use).toHaveCount(0);
  await detect(page);await expect(use).toHaveCount(1);
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  await pickEditPoint(page,[1,1]);
  await detect(page);await candidateSelect(page).selectOption({index:1});
  await expect(page.getByRole('button',{name:'部屋指定点1',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'部屋指定点1',exact:true}).focus();await page.keyboard.press('ArrowRight');
  await page.getByLabel('部屋名',{exact:true}).fill('居間');
  expect(await page.evaluate(()=>localStorage.getItem('syncterior.drawing'))).toEqual(before);
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();
  await expect(editDrawing(page).getByText('居間',{exact:true})).toBeVisible();
  await detect(page);await expect(use).toHaveCount(0);
  await expect(page.getByRole('button',{name:'部屋候補を閉じる',exact:true})).toHaveCount(0);
  const editor=page.getByRole('region',{name:'図面の編集',exact:true});
  await editor.getByRole('button',{name:'元に戻す',exact:true}).click();
  await expect(editDrawing(page).getByText('居間',{exact:true})).toHaveCount(0);
  await editor.getByRole('button',{name:'やり直す',exact:true}).click();
  await page.getByRole('button',{name:'図面を保存',exact:true}).click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('syncterior.drawing')).plan);
  expect(saved.walls).toEqual(plan.walls);expect(saved.annotations.rooms).toHaveLength(1);
  expect(saved.annotations.rooms[0].points[0][0]).toBeCloseTo(.51,2);
  await detect(page);await expect(use).toHaveCount(0);
  await page.getByRole('button',{name:'選択・線や頂点を動かす',exact:true}).click();
  await page.getByRole('button',{name:'壁1を選択',exact:true}).focus();await page.keyboard.press('ArrowDown');
  await expect(use).toHaveCount(0);
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  await page.getByRole('button',{name:'輪郭を描き直す',exact:true}).click();
  for(const p of [[1,1],[3,1],[3,3],[1,3]]) await pickEditPoint(page,p);
  await page.getByLabel('部屋名',{exact:true}).fill('手動の部屋');
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();
  await expect(editDrawing(page).getByText('手動の部屋',{exact:true})).toBeVisible();
});

test('候補なしでも手動指定を保ち、画像から変換した壁からも検出を実行できる',async({page})=>{
  await page.addInitScript(plan=>localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan})),newDrawing());
  await page.goto('/planner');await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  await pickEditPoint(page,[1,1]);await detect(page);
  await expect(candidates(page)).toContainText('部屋候補がありません');
  await expect(page.getByRole('button',{name:'部屋指定点1',exact:true})).toBeVisible();
  await importDrawingImage(page);await detect(page);
  await expect(firstOption(page)).toHaveCount(1);
});

test('背景画像に部屋候補があっても現在の図面の壁だけで検出し、壁を全て削除すると候補を出さない',async({page})=>{
  await page.addInitScript(()=>{
    const Native=window.Worker;window.__roomPlanMessages=[];
    window.Worker=class extends Native {
      constructor(url,options){
        super(url,options);this.__drawingRooms=String(url).includes('drawing-room-worker');
        if(String(url).includes('opencv-worker')) this.addEventListener('message',({data})=>{
          data.roomCandidates=[[[.25,.3],[.4,.3],[.4,.5],[.25,.5]]];
        });
      }
      postMessage(data){if(this.__drawingRooms)window.__roomPlanMessages.push(structuredClone(data));super.postMessage(data);}
    };
  });
  await page.goto('/planner');await importDrawingImage(page);await detect(page);
  await expect(firstOption(page)).toHaveCount(1);
  await expect(candidateSelect(page).locator('option')).toHaveCount(2);
  const message=await page.evaluate(()=>window.__roomPlanMessages.at(-1));
  expect(message.version).toBe(1);expect(message.walls.length).toBeGreaterThan(0);
  expect(message).not.toHaveProperty('imageCandidates');expect(message).not.toHaveProperty('roomCandidates');
  await page.getByRole('button',{name:'線を消す',exact:true}).click();
  const walls=editDrawing(page).getByRole('button',{name:/^壁\d+を選択$/});
  const count=await walls.count();
  for(let i=0;i<count;i++) await walls.first().press('Enter');
  await detect(page);await expect(candidates(page)).toContainText('部屋候補がありません');
  await expect(firstOption(page)).toHaveCount(0);
  await expect(editDrawing(page).locator('image')).toHaveCount(1);
});

test('取消・再実行・壁編集・別図面への切替で古いWorker結果を適用しない',async({page})=>{
  await page.addInitScript(plan=>{
    localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan}));
    const Native=window.Worker;window.__roomJobs=[];
    window.Worker=class extends Native {
      constructor(url,options) { super(url,options);if(String(url).includes('drawing-room-worker')) window.__roomJobs.push(this); }
      postMessage(data) { if(window.__roomJobs.includes(this)) return;super.postMessage(data); }
    };
  },plan);
  await page.goto('/planner');await detect(page);
  await page.getByRole('button',{name:'部屋候補を閉じる',exact:true}).click();
  const deliver=()=>page.evaluate(()=>window.__roomJobs.forEach(worker=>worker.onmessage?.({data:{candidates:[{id:'stale',points:[[1,1],[2,1],[2,2]],area:1,label:[1,1]}]}})));
  await deliver();await expect(firstOption(page)).toHaveCount(0);
  await detect(page);await detect(page);
  await page.evaluate(()=>window.__roomJobs[1].onmessage?.({data:{candidates:[]}}));
  await expect(candidates(page)).toContainText('検出しています');
  await page.getByRole('button',{name:'選択・線や頂点を動かす',exact:true}).click();
  await page.getByRole('button',{name:'壁1を選択',exact:true}).focus();await page.keyboard.press('ArrowDown');
  await deliver();await expect(firstOption(page)).toHaveCount(0);
  await detect(page);await page.getByRole('button',{name:'新しい図面を作成',exact:true}).click();
  await page.getByRole('button',{name:'新規作成',exact:true}).click();
  await acceptChange(page, '図面を置き換える');
  await deliver();await expect(firstOption(page)).toHaveCount(0);
});

for(const image of ['monochrome.jpg','colored.jpg','dark-background.jpg','textured.jpg','holdout/cottage.png','holdout/riverside.png']) {
  test(`実画像 ${image} の変換後の壁から候補を出し、画像マスク候補と輪郭を比較する`,{tag:['@quality','@quality-only']},async({page},info)=>{
    const {fileURLToPath}=await import('node:url');
    const {openImageImport}=await import('./fixtures/workspace.js');
    await page.goto('/planner');await openImageImport(page);
    await page.getByLabel('間取り画像',{exact:true}).setInputFiles(fileURLToPath(new URL(`./fixtures/floor-plans/${image}`,import.meta.url)));
    await expect(page.getByRole('status').filter({hasText:'解析できました。サイズを合わせてください。'})).toBeVisible();
    await page.getByRole('combobox',{name:'サイズ合わせの方法',exact:true}).selectOption('tatami');
    const mask=await page.locator('.floor-room-candidate').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('points')));
    await info.attach('画像マスク候補',{body:await page.locator('.floor-drawing').screenshot(),contentType:'image/png'});
    await page.getByRole('button',{name:'図面へ変換',exact:true}).click();
    await finishDrawingReplacement(page);
    await page.getByRole('button',{name:'図面を保存',exact:true}).click();
    const before=await page.evaluate(()=>localStorage.getItem('syncterior.drawing'));
    await detect(page);
    await expect(candidateSelect(page)).toHaveAttribute('aria-busy','false');
    const graph=await editDrawing(page).locator('polygon[stroke-dasharray]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('points')));
    expect(await page.evaluate(()=>localStorage.getItem('syncterior.drawing'))).toBe(before);
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('syncterior.personal-room')).room.customPlan)).toEqual(JSON.parse(before).plan);
    await info.attach('壁接続候補',{body:await editDrawing(page).screenshot(),contentType:'image/png'});
    await info.attach('輪郭比較',{body:JSON.stringify({image,plan:JSON.parse(before).plan,mask,graph}),contentType:'application/json'});
    console.log(`部屋候補比較 ${info.project.name} ${image}: 画像マスク ${mask.length} / 壁接続 ${graph.length}`);
  });
}

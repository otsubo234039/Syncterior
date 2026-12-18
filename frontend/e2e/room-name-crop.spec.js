import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/test.js';
import { openImageImport, finishDrawingReplacement } from './fixtures/workspace.js';
import { editDrawing, pickEditPoint } from './fixtures/plan-edit.js';
import { trackRoomNameOcr,ocrCalls } from './fixtures/room-name-ocr.js';

// 画像を目視した部屋の外接範囲。元画像の全室を注釈した正解データではない。
for (const [index, [file, width, height, box, name, prefetched]] of [
  ['monochrome.jpg',335,448,[90,95,181,179],'トイレ'],
  ['colored.jpg',554,554,[337,29,414,120],'浴室'],
  ['colored.jpg',554,554,[329,238,362,317],'収納',true],
].entries()) test(`実画像 ${file} の指定した部屋から「${name}」を読み取り、元画像の位置へ照合する`,{tag:index===0?['@quality','@desktop-only']:['@quality','@quality-only']},async({page},info)=>{
  if(prefetched)await trackRoomNameOcr(page);
  await page.goto('/planner');await openImageImport(page);
  await page.getByLabel('間取り画像',{exact:true}).setInputFiles(fileURLToPath(new URL(`./fixtures/floor-plans/${file}`,import.meta.url)));
  await expect(page.getByRole('status').filter({hasText:'解析できました。サイズを合わせてください。'})).toBeVisible();
  if(prefetched)await expect.poll(()=>page.evaluate(()=>window.__roomOcr.results.filter(result=>result.type==='predict').length)).toBe(1);
  await page.getByRole('button',{name:'図面へ変換',exact:true}).click();
  await finishDrawingReplacement(page);
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  await page.getByRole('button',{name:'輪郭を描き直す',exact:true}).click();
  const [w,d]=await editDrawing(page).locator('image').evaluate(node=>[Number(node.getAttribute('width')),Number(node.getAttribute('height'))]);
  const [left,top,right,bottom]=box;
  for(const [x,y]of [[left,top],[right,top],[right,bottom],[left,bottom]]) await pickEditPoint(page,[x/width*w,y/height*d]);
  const start=Date.now();
  const candidate=page.getByRole('button',{name:`部屋名候補「${name}」を入力`,exact:true});
  await expect(candidate).toBeVisible();await expect(page.getByLabel('部屋名',{exact:true})).toBeEmpty();
  if(prefetched)expect(await ocrCalls(page,'predict')).toBeGreaterThanOrEqual(1);
  await candidate.click();await expect(page.getByLabel('部屋名',{exact:true})).toHaveValue(name);
  await info.attach('実図面の部屋を切り出した部屋名候補',{body:await page.getByRole('region',{name:'図面モード',exact:true}).screenshot(),contentType:'image/png'});
  console.log(`部屋名OCR切出し部分評価 ${info.project.name}: ${JSON.stringify({file,name,box,elapsedMs:Date.now()-start})}`);
  await page.getByRole('button',{name:'この部屋を登録',exact:true}).click();
  // 狭い部屋では名前を省略するため、全文は登録一覧とラベルの代替名で確認する。
  await expect(page.getByLabel('登録した部屋',{exact:true}).getByRole('option',{name,exact:true})).toHaveCount(1);
  await expect(editDrawing(page).getByLabel(new RegExp(`^${name} `))).toBeVisible();
});

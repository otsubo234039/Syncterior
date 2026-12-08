import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/test.js';
import { openImageImport } from './fixtures/workspace.js';
import { editDrawing, pickEditPoint } from './fixtures/plan-edit.js';
import { extractRoomWords } from '../src/features/room-planner/utils/room-name-candidates.js';

// 元画像の室名を目視で列挙した部分評価。帖数や図面全体の認識率ではない。
const references = [
  ['monochrome.jpg',['玄関','廊下','脱衣室','浴室','トイレ','洋室','キッチン','LDK','バルコニー']],
  ['colored.jpg',['洋室','浴室','WC','収納','玄関','LDK','バルコニー','クローゼット']],
  ['dark-background.jpg',['LDK','寝室']],
  ['textured.jpg',['玄関','トイレ','洗面室','浴室','脱衣室','子供室','寝室','LDK']],
];
for (const [file, expected] of references) test(`日本語図面 ${file} の実OCRで室名の取り逃がしと誤候補を記録する`,async({page},info)=>{
  await page.addInitScript(()=>{
    window.__ocrEvaluation=[];
    const Native=window.Worker;
    window.Worker=class extends Native {
      constructor(...args){super(...args);const records=[];if(String(args[0]).includes('worker.min-'))window.__ocrEvaluation.push(records);this.addEventListener('message',({data})=>{
        if(data.width && data.height) window.__imageSize=[data.width,data.height];
        if(data.action==='recognize' && data.status==='resolve') records.push(data.data.blocks);
      });}
    };
  });
  await page.goto('/planner');await openImageImport(page);
  await page.getByLabel('間取り画像',{exact:true}).setInputFiles(fileURLToPath(new URL(`./fixtures/floor-plans/${file}`,import.meta.url)));
  await expect(page.getByRole('status').filter({hasText:'解析できました。サイズを合わせてください。'})).toBeVisible();
  await page.getByRole('button',{name:'図面へ変換',exact:true}).click();
  await page.getByRole('button',{name:'部屋を登録',exact:true}).click();
  await page.getByRole('button',{name:'輪郭を描き直す',exact:true}).click();
  const [w,d]=await editDrawing(page).locator('image').evaluate(node=>[Number(node.getAttribute('width')),Number(node.getAttribute('height'))]);
  const start=Date.now();
  for(const point of [[0,0],[w,0],[w,d],[0,d]])await pickEditPoint(page,point);
  await expect(page.getByLabel('室名',{exact:true})).toHaveAttribute('aria-busy','true');
  await expect.poll(()=>page.evaluate(()=>window.__ocrEvaluation.at(-1)?.length??0)).toBeGreaterThan(0);
  await expect(page.getByLabel('室名',{exact:true})).toHaveAttribute('aria-busy','false');
  const result=await page.evaluate(()=>({blocks:window.__ocrEvaluation.at(-1),size:window.__imageSize}));
  expect(result.blocks.length).toBeLessThanOrEqual(4);
  const [width,height]=result.size;
  const words=result.blocks.flatMap((blocks,i)=>{const rotation=[0,270,90,180][i];return extractRoomWords(blocks,(rotation%180?height:width)*2,(rotation%180?width:height)*2,rotation);});
  const names=[...new Set(words.map(word=>word.name))];
  const evaluation={file,elapsedMs:Date.now()-start,expected,names,missed:expected.filter(name=>!names.includes(name)),unexpected:names.filter(name=>!expected.includes(name)),words};
  await info.attach('室名OCRの部分評価',{body:JSON.stringify(evaluation,null,2),contentType:'application/json'});
  console.log(`室名OCR部分評価 ${info.project.name}: ${JSON.stringify(evaluation)}`);
  expect(await page.evaluate(()=>localStorage.getItem('syncterior.drawing'))).toBeNull();
});

import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/test.js';
import { openImageImport } from './fixtures/workspace.js';
import { paddleRoomWords } from '../src/features/room-planner/utils/paddle-room-words.js';
import { trackRoomNameOcr } from './fixtures/room-name-ocr.js';

// 元画像の部屋名を目視で列挙した部分評価。帖数や図面全体の認識率ではない。
const references = [
  ['monochrome.jpg',['玄関','廊下','脱衣室','浴室','トイレ','洋室','キッチン','LDK','バルコニー']],
  ['colored.jpg',['洋室','浴室','WC','収納','玄関','LDK','バルコニー','クローゼット']],
  ['dark-background.jpg',['LDK','寝室']],
  ['textured.jpg',['玄関','トイレ','洗面室','浴室','脱衣室','子供室','寝室','LDK']],
];
for (const [file, expected] of references) test(`日本語図面 ${file} の実OCRで部屋名の取り逃がしと誤候補を記録する`,{tag:['@quality','@quality-only']},async({page},info)=>{
  await trackRoomNameOcr(page);
  await page.goto('/planner');await openImageImport(page);
  await page.getByLabel('間取り画像',{exact:true}).setInputFiles(fileURLToPath(new URL(`./fixtures/floor-plans/${file}`,import.meta.url)));
  await expect(page.getByRole('status').filter({hasText:'解析できました。サイズを合わせてください。'})).toBeVisible();
  const start=Date.now();
  await expect.poll(()=>page.evaluate(()=>window.__roomOcr.results.filter(result=>result.type==='predict').length)).toBe(1);
  const result=await page.evaluate(()=>window.__roomOcr.results.find(result=>result.type==='predict').data[0]);
  const words=paddleRoomWords(result,{x:0,y:0,width:1,height:1},{width:1,height:1});
  const names=[...new Set(words.map(word=>word.name))];
  const evaluation={file,elapsedMs:Date.now()-start,expected,names,missed:expected.filter(name=>!names.includes(name)),unexpected:names.filter(name=>!expected.includes(name)),words,raw:result.items};
  await info.attach('部屋名OCRの部分評価',{body:JSON.stringify(evaluation,null,2),contentType:'application/json'});
  console.log(`部屋名OCR部分評価 ${info.project.name}: ${JSON.stringify(evaluation)}`);
  expect(await page.evaluate(()=>localStorage.getItem('syncterior.drawing'))).toBeNull();
});

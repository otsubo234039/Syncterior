// 手動実験専用。製品依存へ追加せず、--packagesで別途導入したSDKを指定する。
import { readFile, writeFile, open, unlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(join(root,'package.json'));
const {createServer}=await import(require.resolve('vite'));
const {chromium}=require('@playwright/test');
const packages=process.argv.find(arg=>arg.startsWith('--packages='))?.slice(11);
if(!packages)throw Error('--packagesに一時導入したSDKのディレクトリを指定してください。');
const directory=resolve(packages),lock=join(root,'.playwright-run.lock');
const handle=await open(lock,'wx');await handle.writeFile(String(process.pid));await handle.close();
let server,browser;
try {
  await writeFile(join(directory,'index.html'),'<script type="module" src="/main.js"></script>');
  await writeFile(join(directory,'main.js'),`import {PaddleOCR} from '@paddleocr/paddleocr-js';
window.run=async()=>{const start=performance.now();window.ocr=await PaddleOCR.create({lang:'japan',ocrVersion:'PP-OCRv5',worker:false,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:'/node_modules/onnxruntime-web/dist/'}});return performance.now()-start;};window.ready=true;`);
  server=await createServer({configFile:false,root:directory,server:{host:'127.0.0.1',port:4199,strictPort:true}});
  await server.listen();browser=await chromium.launch({headless:true});
  const page=await browser.newPage();await page.goto('http://127.0.0.1:4199');await page.waitForFunction(()=>window.ready);
  const initMs=await page.evaluate(()=>window.run()),out=[];
  for(const[name,box]of [['monochrome',[90,95,181,179]],['colored',[337,29,414,120]],...['monochrome','colored','dark-background','textured','cottage','riverside'].map(name=>[name,null])]) {
    const file=['cottage','riverside'].includes(name)?`holdout/${name}.png`:`${name}.jpg`;
    const bytes=await readFile(join(root,'e2e/fixtures/floor-plans',file));
    const result=await page.evaluate(async({bytes,box})=>{
      const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)]));box??=[0,0,bitmap.width,bitmap.height];
      const canvas=document.createElement('canvas');canvas.width=(box[2]-box[0])*2;canvas.height=(box[3]-box[1])*2;
      const context=canvas.getContext('2d');
      context.drawImage(bitmap,box[0],box[1],box[2]-box[0],box[3]-box[1],0,0,canvas.width,canvas.height);bitmap.close();
      const start=performance.now(),result=await window.ocr.predict(canvas);return {ms:performance.now()-start,result};
    },{bytes:[...bytes],box});
    out.push({name,box,...result});console.log(JSON.stringify({name,box,ms:result.ms,text:result.result[0].items.map(item=>item.text)}));
  }
  await writeFile(join(root,'docs/room-registration-assets/ocr-paddle-browser-trials.json'),JSON.stringify({initMs,out},null,2)+'\n');
} finally {
  try {await browser?.close();await server?.close();}finally{await unlink(lock);}
}

// 手動実験用。製品のOCR状態・保存・依存は変更しない。
import { createWorker } from 'tesseract.js';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import japaneseUrl from '@tesseract.js-data/jpn/4.0.0_best_int/jpn.traineddata.gz?url';
import { recognizeRoomNames } from '../../src/features/room-planner/utils/room-name-ocr.js';
import { extractRoomWords, roomOcrRegion, pointInRoom } from '../../src/features/room-planner/utils/room-name-candidates.js';
import { recognizeFloorPlan } from '../../src/features/room-planner/utils/floor-plan-image.js';
import { ocrBorderInk } from '../../src/features/room-planner/utils/room-name-image.js';

let tess, paddle;
window.prepareTess=async()=>{
  const start=performance.now();
  tess=await createWorker('jpn',1,{workerPath:workerUrl,corePath:coreUrl,langPath:new URL('.',new URL(japaneseUrl,location.href)).href,cacheMethod:'none',workerBlobURL:false});
  return performance.now()-start;
};
window.preparePaddle=async(worker=true,version='v5')=>{
  const start=performance.now(),{PaddleOCR}=await import('@paddleocr/paddleocr-js');
  paddle=await PaddleOCR.create({lang:'japan',ocrVersion:'PP-OCRv5',worker:worker?{createWorker:()=>{const active=new Worker('/ux-paddle-worker.js',{type:'module'});window.latestPaddleWorker=active;const post=active.postMessage.bind(active);active.postMessage=(message,...args)=>{window.lastPaddleRequestType=message.type;return post(message,...args);};return active;}}:false,
    textDetectionModelName:version==='v6'?'PP-OCRv6_small_det':'PP-OCRv5_mobile_det',textRecognitionModelName:version==='v6'?'PP-OCRv6_small_rec':'PP-OCRv5_mobile_rec',
    textDetectionModelAsset:{url:`/ux-models/${version==='v6'?'v6-':''}det.tar`},textRecognitionModelAsset:{url:`/ux-models/${version==='v6'?'v6-':''}rec.tar`},
    ortOptions:{backend:'wasm',numThreads:1,wasmPaths:'/ux-ort/'}});
  return performance.now()-start;
};
window.dispose=async()=>{await tess?.terminate();await paddle?.dispose();tess=paddle=null;};
async function load(name){
  const bitmap=await createImageBitmap(await(await fetch('/ux-images/'+name)).blob());
  const ratio=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.round(bitmap.width*ratio);canvas.height=Math.round(bitmap.height*ratio);
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return{pixels:canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)};
}
async function render(image,points,rotation=0,magnification=2,clean=false,quality='high'){
  const region=roomOcrRegion(points,image.pixels.width,image.pixels.height);
  const bitmap=await createImageBitmap(image.pixels,region.x,region.y,region.width,region.height);
  const scale=Math.min(magnification,2048/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.round((rotation%180?bitmap.height:bitmap.width)*scale);canvas.height=Math.round((rotation%180?bitmap.width:bitmap.height)*scale);
  const context=canvas.getContext('2d',{willReadFrequently:true});context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.imageSmoothingQuality=quality;context.scale(scale,scale);
  if(rotation===90)context.translate(bitmap.height,0);if(rotation===180)context.translate(bitmap.width,bitmap.height);if(rotation===270)context.translate(0,bitmap.width);
  context.rotate(rotation*Math.PI/180);context.drawImage(bitmap,0,0);bitmap.close();
  if(clean){const pixels=context.getImageData(0,0,canvas.width,canvas.height),border=ocrBorderInk(pixels.data,canvas.width,canvas.height);if(border){for(let i=0;i<border.length;i++)if(border[i])pixels.data.fill(255,i*4,i*4+4);context.putImageData(pixels,0,0);}}
  return {canvas,region};
}
async function tessScan(image,points,all=false){
  const words=[];let attempts=0;
  for(const rotation of [0,270,90,180]){
    await tess.setParameters({tessedit_pageseg_mode:'11'});
    let {canvas,region}=await render(image,points,rotation);
    let data=(await tess.recognize(canvas,{}, {blocks:true,text:true})).data;attempts++;
    let found=extractRoomWords(data.blocks,canvas.width,canvas.height,rotation);
    if(!found.length&&!all){
      await tess.setParameters({tessedit_pageseg_mode:'6'});
      for(const scale of [2,4]){
        canvas=(await render(image,points,rotation,scale,true)).canvas;
        data=(await tess.recognize(canvas,{}, {blocks:true,text:true})).data;attempts++;
        found=extractRoomWords(data.blocks,canvas.width,canvas.height,rotation);if(found.length)break;
      }
    }
    words.push(...found.map(word=>({...word,center:[(region.x+word.center[0]*region.width)/image.pixels.width,(region.y+word.center[1]*region.height)/image.pixels.height]})));
    if(!all&&words.some(word=>word.confidence>=60&&pointInRoom(word.center,points)))break;
  }
  return{words,attempts};
}
function paddleWords(result){
  const {width,height}=result.image;
  return extractRoomWords([{paragraphs:[{lines:result.items.map(item=>({text:item.text,confidence:item.score*100,bbox:{x0:Math.max(0,Math.min(...item.poly.map(p=>p[0]))),y0:Math.max(0,Math.min(...item.poly.map(p=>p[1]))),x1:Math.min(width,Math.max(...item.poly.map(p=>p[0]))),y1:Math.min(height,Math.max(...item.poly.map(p=>p[1])))}}))}]}],width,height);
}
window.run=async({engine,file,points,all=false,magnification=2,quality='high'})=>{
  const image=await load(file),start=performance.now();let result;
  if(engine==='current')result={words:await recognizeRoomNames(image,undefined,points)};
  else if(engine==='tess')result=await tessScan(image,points,all);
  else{const{canvas,region}=await render(image,points,0,magnification,false,quality);const[value]=await paddle.predict(canvas);result={words:paddleWords(value).map(word=>({...word,center:[(region.x+word.center[0]*region.width)/image.pixels.width,(region.y+word.center[1]*region.height)/image.pixels.height]})),raw:value.items,metrics:value.metrics};}
  return{...result,ms:performance.now()-start};
};
window.probe=async(engine,file)=>{
  const tasks=[],delays=[];let previous=performance.now();
  const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(entry=>entry.duration)));observer.observe({type:'longtask'});
  const interval=setInterval(()=>{const now=performance.now();delays.push(now-previous);previous=now;},16);
  try{const result=await window.run({engine,file,all:true});await new Promise(resolve=>setTimeout(resolve,32));return{...result,eventLoop:{maxGapMs:Math.max(...delays),longTasks:tasks.length,maxLongTaskMs:Math.max(0,...tasks)}};}
  finally{clearInterval(interval);observer.disconnect();}
};
window.ready=true;

window.importTiming=async(strategy)=>{
  const image=await load('colored.jpg'),start=performance.now();let wallReady,ocrReady,initReady;
  const walls=async()=>{await recognizeFloorPlan(image,new AbortController().signal);wallReady=performance.now()-start;};
  const names=async()=>{await window.preparePaddle(true);initReady=performance.now()-start;const {canvas}=await render(image,undefined,0,2,false,'low');await paddle.predict(canvas);ocrReady=performance.now()-start;};
  if(strategy==='serial'){await walls();await names();}else await Promise.all([walls(),names()]);
  return{strategy,wallReadyMs:wallReady,ocrReadyMs:ocrReady,initReadyMs:initReady};
};
window.startCancellable=(kind)=>{
  window.lastPaddleRequestType=null;window.cancelState={outer:'pending',sdk:'pending'};
  const work=kind==='init'?window.preparePaddle(true):window.run({engine:'paddle',file:'colored.jpg'});
  work.then(()=>window.cancelState.sdk='resolved',()=>window.cancelState.sdk='rejected');
  let reject;
  const aborted=new Promise((resolve,fail)=>{reject=fail;});
  Promise.race([work,aborted]).then(()=>window.cancelState.outer='resolved',()=>window.cancelState.outer='aborted');
  window.cancelJob=()=>{const start=performance.now();window.latestPaddleWorker?.terminate();reject(new DOMException('中止','AbortError'));return performance.now()-start;};
};

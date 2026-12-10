import { roomOcrRegion,pointInRoom } from './room-name-candidates.js';
import { paddleRoomWords } from './paddle-room-words.js';

const abortError=()=>new DOMException('文字認識を中止しました。','AbortError');
async function render(image,region,rotation){
  const bitmap=await createImageBitmap(image.pixels,region.x,region.y,region.width,region.height);
  const canvas=document.createElement('canvas');
  try{
    const scale=Math.min(2,2048/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.round((rotation%180?bitmap.height:bitmap.width)*scale);canvas.height=Math.round((rotation%180?bitmap.width:bitmap.height)*scale);
    const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.imageSmoothingQuality='low';context.scale(scale,scale);
    if(rotation===90)context.translate(bitmap.height,0);if(rotation===180)context.translate(bitmap.width,bitmap.height);if(rotation===270)context.translate(0,bitmap.width);
    context.rotate(rotation*Math.PI/180);context.drawImage(bitmap,0,0);
    return{canvas,release(){canvas.width=canvas.height=0;}};
  }finally{bitmap.close();}
}

// 認識の寿命と前処理を管理する。中止時はWorkerの未完了Promiseを待たない。
export function createPaddleOcrEngine({urls,createSdk,WorkerClass=globalThis.Worker,renderImage=render}){
  let disposed=false,worker=null,sdk=null,initializing=null;const pending=new Set();
  const assertActive=()=>{if(disposed)throw abortError();};
  const absolute=value=>new URL(value,location.href).href;
  const dispose=(error=abortError())=>{
    if(disposed)return;disposed=true;if(sdk?.dispose)sdk.dispose();else worker?.terminate();worker=null;sdk=null;
    for(const job of [...pending])job.finish(error);
  };
  const request=(operation,timeout)=>new Promise((resolve,reject)=>{
    if(disposed){reject(abortError());return;}
    let ended=false,timer;
    const job={finish(error,value){if(ended)return;ended=true;clearTimeout(timer);pending.delete(job);error?reject(error):resolve(value);}};
    pending.add(job);timer=setTimeout(()=>dispose(new Error('文字認識が時間内に完了しませんでした。')),timeout);
    Promise.resolve().then(()=>{assertActive();return operation();}).then(value=>job.finish(null,value),error=>job.finish(error));
  });
  const initialize=()=>initializing??=request(async()=>{
    const instance=await createSdk({initialize:false,lang:'japan',ocrVersion:'PP-OCRv5',worker:{createWorker:()=>{
      assertActive();worker=new WorkerClass(absolute(urls['room-name-worker.js']),{type:'module'});return worker;
    }},textDetectionModelName:'PP-OCRv5_mobile_det',textRecognitionModelName:'PP-OCRv5_mobile_rec',
      textDetectionModelAsset:{url:absolute(urls['det.tar'])},textRecognitionModelAsset:{url:absolute(urls['rec.tar'])},
      ortOptions:{backend:'wasm',numThreads:1,wasmPaths:new URL('.',absolute(urls['ort-wasm-simd-threaded.jsep.mjs'])).href}});
    assertActive();sdk=instance;await request(()=>instance.initialize(),60_000);assertActive();
  },60_000);
  return{initialize,dispose,
    recognize(image,points){return request(async()=>{
      await initialize();assertActive();
      const region=roomOcrRegion(points,image.pixels.width,image.pixels.height),words=[],start=performance.now();
      const rotations=points?[0,270,90,180]:[0];
      for(const rotation of rotations){
        const frame=await renderImage(image,region,rotation);
        try{
          assertActive();const results=await request(()=>sdk.predict(frame.canvas),points?10_000:90_000);assertActive();
          if(!Array.isArray(results)||results.length!==1||results[0]?.image?.width!==frame.canvas.width||results[0]?.image?.height!==frame.canvas.height)throw Error('文字認識の応答が不正です。');
          words.push(...paddleRoomWords(results[0],region,image.pixels,rotation));
        }finally{frame.release();}
        if(!points||words.some(word=>pointInRoom(word.center,points))||performance.now()-start>=2000)break;
      }
      return words;
    },90_000);},
  };
}

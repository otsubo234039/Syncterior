import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recognizeRoomNamesJob } from '../room-name-ocr-job.js';

const urls = { workerUrl: '/worker.js', coreUrl: '/core.js', japaneseUrl: '/jpn.gz' };
function environment(t, reply) {
  const jobs = [];
  const previous = ['location','Worker'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]);
  t.after(() => { for (const [key,descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis,key,descriptor); else delete globalThis[key]; } });
  globalThis.location = { href: 'http://localhost/' };
  globalThis.Worker = class {
    constructor() { jobs.push(this); this.terminated = false; }
    terminate() { this.terminated = true; }
    postMessage(message) { this.message = message; reply?.(this,message); }
  };
  return jobs;
}

test('初期化中の取消でWorkerを直ちに終了し、遅延応答を適用しない',async t=>{
  const jobs=environment(t), controller=new AbortController();
  const result=recognizeRoomNamesJob({},controller.signal,urls);
  assert.equal(jobs.length,1);controller.abort();
  await assert.rejects(result,{name:'AbortError'});assert.equal(jobs[0].terminated,true);
  jobs[0].onmessage({data:{...jobs[0].message,status:'resolve',data:{}}});
});

test('開始前の取消ではWorkerを作らず、初期化エラーでは終了して手入力を案内する',async t=>{
  const jobs=environment(t,(worker,message)=>queueMicrotask(()=>worker.onmessage({data:{...message,status:'reject',data:'error'}})));
  const controller=new AbortController();controller.abort();
  await assert.rejects(recognizeRoomNamesJob({},controller.signal,urls),{name:'AbortError'});assert.equal(jobs.length,0);
  await assert.rejects(recognizeRoomNamesJob({},undefined,urls),/文字認識に失敗/);assert.equal(jobs[0].terminated,true);
});

test('別ジョブの応答と進捗は完了扱いにせず、タイムアウトでWorkerを終了する',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const jobs=environment(t), result=recognizeRoomNamesJob({},undefined,urls);
  const worker=jobs[0];worker.onmessage({data:{...worker.message,jobId:'old',status:'resolve',data:{}}});
  worker.onmessage({data:{...worker.message,status:'progress',data:{}}});
  assert.equal(worker.terminated,false);t.mock.timers.tick(90_000);
  await assert.rejects(result,/時間内に完了/);assert.equal(worker.terminated,true);
});

test('ブラウザのWorkerエラーでも終了し、元の画像を変更しない',async t=>{
  const jobs=environment(t), image={pixels:{data:new Uint8Array([1,2,3])}}, before=structuredClone(image);
  const result=recognizeRoomNamesJob(image,undefined,urls);jobs[0].onerror();
  await assert.rejects(result,/起動できません/);assert.equal(jobs[0].terminated,true);assert.deepEqual(image,before);
});

test('指定した部屋を切り出して罫線用の再試行を行い、文字位置を元画像へ戻してBitmapを解放する',async t=>{
  let mode='11', recognized=0, closed=0, crop, downloadSignal, smallSide;
  const jobs=environment(t,(worker,message)=>queueMicrotask(()=>{
    if(message.action==='setParameters') mode=message.payload.params.tessedit_pageseg_mode;
    let data={};
    if(message.action==='recognize') {
      recognized++;
      data={blocks:mode==='6' && smallSide>=160 ? [{paragraphs:[{lines:[{text:'洋室',confidence:90,bbox:{x0:10,y0:20,x1:30,y1:40}}]}]}] : []};
    }
    worker.onmessage({data:{...message,status:'resolve',data}});
  }));
  const previous=['document','createImageBitmap'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
  t.after(()=>{for(const[key,descriptor]of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}});
  globalThis.document={createElement:()=>({width:0,height:0,getContext(){smallSide=Math.min(this.width,this.height);const canvas=this;return{fillRect(){},scale(){},translate(){},rotate(){},drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(canvas.width*canvas.height*4).fill(255)}),putImageData(){}};},toBlob:callback=>callback(new Blob())})};
  globalThis.createImageBitmap=async(image,x,y,width,height)=>{crop=[x,y,width,height];return{width,height,close(){closed++;}};};
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{downloadSignal=signal;return new Response(new Uint8Array([1,2]));});
  const words=await recognizeRoomNamesJob({pixels:{width:100,height:200}},undefined,{...urls,points:[[.1,.1],[.5,.1],[.5,.5],[.1,.5]]});
  assert.deepEqual(crop,[10,20,40,80]);assert.equal(recognized,3);assert.equal(words.length,1);
  assert.deepEqual(words[0].center,[.15,.1375]);assert.equal(closed,1);assert.equal(jobs[0].terminated,true);assert.equal(downloadSignal.aborted,true);
});

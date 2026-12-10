import {test}from'node:test';
import assert from'node:assert/strict';
import {createPaddleWorkerClient}from'../paddle-worker-client.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(t){
 const sent=[];let ended=0,closed=0;
 const worker={postMessage(message,transfer){sent.push({message,transfer});},terminate(){ended++;}};
 t.mock.method(globalThis,'createImageBitmap',async()=>({width:20,height:10,close(){closed++;}}));
 const client=createPaddleWorkerClient({worker:{createWorker:()=>worker},textDetectionModelAsset:{url:'/det.tar'},textRecognitionModelAsset:{url:'/rec.tar'},ortOptions:{backend:'wasm',numThreads:1,wasmPaths:'/wasm/'}},{pipelineName:'OCR'});
 const reply=(index,payload={},status='success')=>worker.onmessage({data:{kind:'worker-transport-response',requestId:sent[index].message.requestId,status,payload}});
 return{client,worker,sent,reply,get ended(){return ended;},get closed(){return closed;}};
}
// Node.jsにはBitmapがないので、ブラウザ境界だけを差し替える。
function bitmap(t){const before=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');globalThis.createImageBitmap=async()=>({});t.after(()=>{if(before)Object.defineProperty(globalThis,'createImageBitmap',before);else delete globalThis.createImageBitmap;});}
test('固定プロトコルで初期化を一回だけ送り、コピーしたBitmapを転送して応答を照合する',async t=>{
 bitmap(t);const f=fixture(t),init=f.client.initialize();assert.equal(f.sent.length,1);assert.equal(f.sent[0].message.type,'init');assert.equal(f.sent[0].message.payload.options.ortOptions.disableWasmProxy,true);
 f.worker.onmessage({data:{kind:'other',requestId:1,status:'success'}});f.worker.onmessage({data:{kind:'worker-transport-response',requestId:999,status:'success'}});
 f.reply(0);await init;await f.client.initialize();assert.equal(f.sent.length,1);
 const job=f.client.predict({});await tick();assert.equal(f.sent[1].message.type,'predict');assert.equal(f.sent[1].transfer[0],f.sent[1].message.payload.sources[0].imageBitmap);
 f.reply(1,[{items:[]}]);assert.deepEqual(await job,[{items:[]}]);assert.equal(f.closed,1);f.client.dispose();assert.equal(f.ended,1);
});
test('認識中の中止では待機も拒否し、遅延応答・再送・再実行を適用しない',async t=>{
 bitmap(t);const f=fixture(t),init=f.client.initialize();f.reply(0);await init;const job=f.client.predict({});await tick();f.client.dispose();await assert.rejects(job,{name:'AbortError'});assert.equal(f.closed,1);f.reply(1,[]);f.client.dispose();assert.equal(f.ended,1);await assert.rejects(f.client.predict({}),{name:'AbortError'});
});
test('Workerエラーと不正な応答ステータスを成功扱いしない',async t=>{
 bitmap(t);const f=fixture(t),init=f.client.initialize();f.worker.onerror();await assert.rejects(init,/起動できません/);f.client.dispose();
 const g=fixture(t),job=g.client.initialize();g.reply(0,{},'error');await assert.rejects(job,/失敗/);g.client.dispose();
});

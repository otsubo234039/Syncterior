import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPaddleOcrEngine} from '../paddle-ocr-engine.js';
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const urls=Object.fromEntries(['room-name-worker.js','det.tar','rec.tar','ort-wasm-simd-threaded.jsep.mjs'].map(name=>[name,'/assets/'+name]));
const image={pixels:{width:100,height:100}},points=[[.1,.1],[.5,.1],[.5,.5],[.1,.5]];
function fixture(t,{init=Promise.resolve(),predict}={}){
 const location=Object.getOwnPropertyDescriptor(globalThis,'location');globalThis.location={href:'http://localhost/planner'};t.after(()=>{if(location)Object.defineProperty(globalThis,'location',location);else delete globalThis.location;});
 const workers=[];let config,created=0,released=0,predictions=0;
 const engine=createPaddleOcrEngine({urls,WorkerClass:class{constructor(url){this.url=url;this.ended=0;workers.push(this);}terminate(){this.ended++;}},
  createSdk:async options=>{config=options;created++;return{initialize(){options.worker.createWorker();return init;},predict(canvas){predictions++;return predict?predict(canvas):Promise.resolve([{image:{width:canvas.width,height:canvas.height},items:[{text:'洋室',score:.9,poly:[[10,10],[30,10],[30,30],[10,30]]}]}]);}};},
  renderImage:async(image,region)=>({canvas:{width:region.width*2,height:region.height*2},release(){released++;}})});
 return{engine,workers,get config(){return config;},get created(){return created;},get released(){return released;},get predictions(){return predictions;}};
}
test('同じWorkerを再利用し、固定した同一配信元のモデルとWASMを渡す',async t=>{
 const f=fixture(t);await f.engine.initialize();await f.engine.initialize();
 const words=await f.engine.recognize(image,points);assert.equal(f.workers.length,1);assert.equal(f.created,1);assert.equal(f.predictions,1);assert.equal(f.released,1);assert.deepEqual(words[0].center,[.2,.2]);
 assert.equal(f.config.ortOptions.numThreads,1);assert.equal(f.config.ortOptions.wasmPaths,'http://localhost/assets/');assert.equal(f.config.textDetectionModelAsset.url,'http://localhost/assets/det.tar');f.engine.dispose();assert.equal(f.workers[0].ended,1);
});
test('初期化中にSDKが応答しなくても中止を完了し、後着した応答で再開しない',async t=>{
 const init=defer(),f=fixture(t,{init:init.promise}),job=f.engine.initialize();await tick();f.engine.dispose();await assert.rejects(job,{name:'AbortError'});assert.equal(f.workers[0].ended,1);
 init.resolve();await tick();await assert.rejects(f.engine.recognize(image,points),{name:'AbortError'});assert.equal(f.predictions,0);
});
test('認識中に中止してもフレームを解放し、SDKの未完了Promiseを待たない',async t=>{
 const response=defer(),f=fixture(t,{predict:()=>response.promise});await f.engine.initialize();const job=f.engine.recognize(image,points);await tick();f.engine.dispose();await assert.rejects(job,{name:'AbortError'});await tick();assert.equal(f.released,1);assert.equal(f.workers[0].ended,1);response.resolve([]);await tick();assert.equal(f.predictions,1);
});
test('初期化の時間切れはWorkerと全ての待機を終了する',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const init=defer(),f=fixture(t,{init:init.promise});const job=f.engine.initialize();const rejected=assert.rejects(job,/時間内/);await tick();t.mock.timers.tick(60_000);await rejected;assert.equal(f.workers[0].ended,1);
});
test('中止済みではエンジンを作らず、不正な応答を部屋名として扱わない',async t=>{
 const f=fixture(t);f.engine.dispose();await assert.rejects(f.engine.initialize(),{name:'AbortError'});assert.equal(f.created,0);
 const g=fixture(t,{predict:()=>Promise.resolve([{image:{width:1,height:1},items:[]}])});await assert.rejects(g.engine.recognize(image,points),/応答が不正/);assert.equal(g.released,1);g.engine.dispose();
});

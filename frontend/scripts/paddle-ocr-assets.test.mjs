import {test}from'node:test';
import assert from'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,readdir}from'node:fs/promises';
import {tmpdir}from'node:os';
import {join}from'node:path';
import {paddleOcrAssets,roomNameModels}from'./paddle-ocr-assets.mjs';
async function fixture(t){
 const path=await mkdtemp(join(tmpdir(),'syncterior-model-test-'));t.after(()=>rm(path,{recursive:true,force:true}));
 const plugin=paddleOcrAssets({cacheDirectory:path});plugin.configResolved({command:'build',base:'/'});
 let emitted=0;return{path,load:()=>plugin.load.call({emitFile(){emitted++;}},plugin.resolveId('virtual:room-name-ocr-assets')),get emitted(){return emitted;}};
}
test('壊れたモデルのキャッシュと不一致の取得結果を配布せず、チェックサム失敗を報告する',async t=>{
 const f=await fixture(t),model=roomNameModels[0],file=join(f.path,model.sha256+'.tar');await writeFile(file,'broken cache');
 let calls=0;t.mock.method(globalThis,'fetch',async(url,{signal})=>{calls++;assert.equal(url,model.url);assert.equal(signal.aborted,false);return new Response('wrong model');});
 await assert.rejects(f.load(),/チェックサム/);assert.equal(calls,1);assert.equal(f.emitted,0);assert.equal(await readFile(file,'utf8'),'broken cache');
});
test('モデル配布元の失敗を隠さず、次回の読み込みで再取得できる',async t=>{
 const f=await fixture(t);let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('',{status:503});});
 await assert.rejects(f.load(),/HTTP 503/);await assert.rejects(f.load(),/HTTP 503/);assert.equal(calls,2);assert.equal(f.emitted,0);assert.deepEqual(await readdir(f.path),[]);
});

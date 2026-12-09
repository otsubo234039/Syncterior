import {test}from'node:test';
import assert from'node:assert/strict';
import {createHash}from'node:crypto';
import {mkdtemp,writeFile,rm}from'node:fs/promises';
import {tmpdir}from'node:os';
import {join}from'node:path';
import {paddleOcrAssets,roomNameModels}from'./paddle-ocr-assets.mjs';

async function fixture(t,modelDirectory){
 const plugin=paddleOcrAssets(modelDirectory?{modelDirectory}:undefined);plugin.configResolved({command:'build',base:'/'});
 const emitted=[];return{emitted,load:()=>plugin.load.call({emitFile(asset){emitted.push(asset);return`asset-${emitted.length}`;}},plugin.resolveId('virtual:room-name-ocr-assets'))};
}

test('リポジトリ内のモデルを検証して同梱し、外部取得しない',async t=>{
 const f=await fixture(t);let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('外部取得は想定しません');});
 const code=await f.load();
 assert.match(code,/export const urls=/);assert.equal(calls,0);
 for(const model of roomNameModels){
  const asset=f.emitted.find(({fileName})=>fileName.endsWith(`/${model.name}`));
  assert.ok(asset);
  const bytes=Buffer.from(asset.source);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),model.sha256);
 }
});

test('チェックサムが異なるモデルを同梱せず、明示的に失敗する',async t=>{
 const modelDirectory=await mkdtemp(join(tmpdir(),'syncterior-model-test-'));t.after(()=>rm(modelDirectory,{recursive:true,force:true}));
 await writeFile(join(modelDirectory,roomNameModels[0].name),'broken model');
 const f=await fixture(t,modelDirectory);
 await assert.rejects(f.load(),/det\.tar のチェックサムが一致しません/);
 assert.equal(f.emitted.length,0);
});

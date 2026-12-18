import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_TEXTURES, isTextureLibrary, readSurfaceTexture } from '../surface-texture.js';
import { saveSurfaceTexture, loadSurfaceTexture } from '../surface-texture-storage.js';
import { defaultSurfaces, isSurfaceSettings, withRoomSurface, roomFloorPreset, roomWallPreset } from '../../data/surfaces.js';
import { createRoomDocument, parseRoomDocument } from '../local-room-storage.js';

const assetId = 'a'.repeat(64), id = `texture-${assetId}`;
const textures = { [id]: {name:'床材の写真',assetId} };

test('取込素材を全体と部屋の床壁へ参照で適用し、保存に画像を混ぜない', () => {
  const surfaces = {...defaultSurfaces,textures,floor:id};
  const next = withRoomSurface(withRoomSurface(surfaces,'room','floor',id),'room','wall',id);
  assert.ok(isSurfaceSettings(next)); assert.equal(roomFloorPreset(next,'room'),id); assert.equal(roomWallPreset(next,'room'),id);
  const document = createRoomDocument({planKey:'studio',items:[]},undefined,next);
  assert.deepEqual(parseRoomDocument(document).surfaces,next);
  assert.ok(JSON.stringify(document).length < 1000);
  assert.equal(JSON.stringify(document.room).includes(assetId),false);
  assert.equal(Object.hasOwn(defaultSurfaces,'textures'),false);
});

test('未知の参照・URL・不正な名前・画像混入・件数上限を拒否する', () => {
  for (const invalid of [null,[],{[id]:{name:'',assetId}},{[id]:{name:'素材',assetId:'b'.repeat(64)}},
    {[id]:{name:'素材',assetId,image:'https://example.com/a.png'}},{url:{name:'素材',assetId}}]) assert.equal(isTextureLibrary(invalid),false);
  const full = Object.fromEntries(Array.from({length:MAX_TEXTURES},(_,i)=>{const hash=i.toString(16).padStart(64,'0');return [`texture-${hash}`,{name:`素材${i}`,assetId:hash}];}));
  assert.ok(isTextureLibrary(full)); assert.equal(isTextureLibrary({...full,[id]:textures[id]}),false);
  assert.equal(isSurfaceSettings({...defaultSurfaces,floor:id}),false);
  assert.equal(isSurfaceSettings({...defaultSurfaces,textures,wall:'https://example.com/x'}),false);
});

test('保存領域が拒否されても画面内の画像を利用でき、欠落・不正な参照は失敗する', async () => {
  const blob = new Blob(['texture-unit-test'],{type:'image/png'});
  const stored = await saveSurfaceTexture(blob);
  assert.match(stored.assetId,/^[a-f0-9]{64}$/);
  // NodeにはIndexedDBがないため、このケースはメモリ上の原本を使う。
  assert.ok(stored.error); assert.strictEqual(await loadSurfaceTexture(stored.assetId),blob);
  assert.equal((await saveSurfaceTexture(blob)).assetId,stored.assetId);
  await assert.rejects(loadSurfaceTexture('../file'));
  await assert.rejects(loadSurfaceTexture('f'.repeat(64)));
  await assert.rejects(saveSurfaceTexture(new Blob(['svg'],{type:'image/svg+xml'})));
});

test('不正なファイル・寸法・取消でbitmapを解放し画像を外部へ送らない', async () => {
  await assert.rejects(readSurfaceTexture({type:'image/svg+xml',size:10}),/JPEG/);
  await assert.rejects(readSurfaceTexture({type:'image/png',size:11*1024*1024}),/10MB/);
  const original = globalThis.createImageBitmap;
  let closed = 0;
  try {
    globalThis.createImageBitmap = async () => ({width:9000,height:32,close:()=>closed++});
    await assert.rejects(readSurfaceTexture({type:'image/png',size:1}),/32〜8192/); assert.equal(closed,1);
    let resolve;
    globalThis.createImageBitmap = () => new Promise(done=>{resolve=done;});
    const controller = new AbortController();
    const result = readSurfaceTexture({type:'image/png',size:1},{signal:controller.signal}); controller.abort();
    resolve({width:64,height:64,close:()=>closed++});
    await assert.rejects(result,{name:'AbortError'}); assert.equal(closed,2);
  } finally { if(original) globalThis.createImageBitmap=original; else delete globalThis.createImageBitmap; }
});

test('大きい画像を縦横比を保って縮小し透過部分を白にしてPNGへ変換する', async () => {
  const originalBitmap = globalThis.createImageBitmap, originalDocument = globalThis.document;
  const calls = []; let closed = 0;
  const blob = new Blob(['converted'], {type:'image/png'});
  const context = {fillRect:(...args)=>calls.push(['fill',...args]),drawImage:(...args)=>calls.push(['draw',...args])};
  const canvas = {getContext:()=>context,toBlob:(done,type)=>{assert.equal(type,'image/png');done(blob);}};
  try {
    globalThis.createImageBitmap = async () => ({width:2048,height:512,close:()=>closed++});
    globalThis.document = {createElement:()=>canvas};
    const result = await readSurfaceTexture({type:'image/webp',size:100,name:'  床の写真.webp'});
    assert.equal(canvas.width,1024); assert.equal(canvas.height,256);
    assert.equal(context.fillStyle,'#fff'); assert.deepEqual(calls[0],['fill',0,0,1024,256]);
    assert.deepEqual(calls[1].slice(2),[0,0,1024,256]);
    assert.equal(result.name,'床の写真'); assert.strictEqual(result.blob,blob); assert.equal(closed,1);
    canvas.toBlob = done=>done(null);
    await assert.rejects(readSurfaceTexture({type:'image/png',size:1}),/取り込めません/);
    assert.equal(closed,2);
  } finally {
    if(originalBitmap) globalThis.createImageBitmap=originalBitmap; else delete globalThis.createImageBitmap;
    if(originalDocument) globalThis.document=originalDocument; else delete globalThis.document;
  }
});

test('素材が上限数でも同一画像を再利用でき、新しい画像は保存前に拒否する', async () => {
  const blob = new Blob(['existing-texture'],{type:'image/png'});
  const stored = await saveSurfaceTexture(blob);
  const full = Object.fromEntries(Array.from({length:MAX_TEXTURES-1},(_,i)=>{const hash=i.toString(16).padStart(64,'0');return [`texture-${hash}`,{name:'素材',assetId:hash}];}));
  full[`texture-${stored.assetId}`] = {name:'既存素材',assetId:stored.assetId};
  assert.equal((await saveSurfaceTexture(blob,full)).assetId,stored.assetId);
  await assert.rejects(saveSurfaceTexture(new Blob(['new-texture'],{type:'image/png'}),full),/20件/);
  await assert.rejects(saveSurfaceTexture(new Blob(['x'.repeat(5*1024*1024+1)],{type:'image/png'})),/正しくありません/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { fullImageCrop, imageCropBounds, imageCropFromPoints, imageBackgroundMask, cropImageBackgroundMask, imageAnalysisSize, imageBackgroundUsesContrast } from '../floor-plan-image-crop.js';

test('全体選択では元画像の画素範囲を変更しない', () => {
  for (const [width, height] of [[32,32], [8192,32], [1920,1080], [4000,5000]]) {
    assert.deepEqual(imageCropBounds(width, height), { x: 0, y: 0, width, height });
    assert.deepEqual(imageCropBounds(width, height, fullImageCrop), imageCropBounds(width, height));
  }
});

test('縮小前に切り出し、拡大せず長辺1024px以内にし、細長い範囲の短辺不足を判別できる', () => {
  assert.deepEqual(imageAnalysisSize({ width: 800,height: 870 }),{ width: 800,height: 870 });
  assert.deepEqual(imageAnalysisSize({ width: 2000,height: 1000 }),{ width: 1024,height: 512 });
  assert.deepEqual(imageAnalysisSize({ width: 1024,height: 32 }),{ width: 1024,height: 32 });
  assert.deepEqual(imageAnalysisSize({ width: 8192,height: 32 }),{ width: 1024,height: 4 });
});

test('逆向きのドラッグと画像外の点を画像内の長方形へ変換する', () => {
  assert.deepEqual(imageCropFromPoints([.8,.9], [.2,.4]), { x: .2, y: .4, width: .8-.2, height: .9-.4 });
  assert.deepEqual(imageCropFromPoints([-1,-1], [2,2]), fullImageCrop);
  assert.equal(imageCropFromPoints([NaN,0], [1,1]), null);
});

test('選択範囲の外側の画素へ揃え、端の画素を失わず画像外へ出ない', () => {
  assert.deepEqual(imageCropBounds(1000, 500, { x: .1001, y: .2001, width: .1001, height: .2001 }),
    { x: 100, y: 100, width: 101, height: 101 });
  assert.deepEqual(imageCropBounds(1000, 500, { x: .968, y: .936, width: .032, height: .064 }),
    { x: 968, y: 468, width: 32, height: 32 });
  assert.equal(imageCropBounds(1000, 500, { x: 0, y: 0, width: .031, height: 1 }), null);
});

test('不正な寸法・空や範囲外の選択を解析へ渡さない', () => {
  for (const [w,h] of [[31,32], [32,8193], [5000,5000], [NaN,100], [100.5,100]]) assert.equal(imageCropBounds(w,h), null);
  for (const crop of [null, {}, { x: 0, y: 0, width: 0, height: 1 }, { x: -.1, y: 0, width: 1, height: 1 },
    { x: 0, y: 0, width: Infinity, height: 1 }, { x: .5, y: 0, width: 1, height: 1 }]) {
    assert.equal(imageCropBounds(1000,1000,crop), null);
  }
});

test('表示座標の丸め誤差で整数画素の範囲を広げたり最小幅を下回ったりしない', () => {
  assert.deepEqual(imageCropBounds(2000,1000, { x: .1-1e-15, y: .1-1e-15, width: .4+2e-15, height: .87+2e-15 }),
    { x: 200, y: 100, width: 800, height: 870 });
});

test('背景に接続した黒だけを判定し、範囲の端で切れる内側の黒い壁を維持する', () => {
  const width = 100, height = 100, data = new Uint8ClampedArray(width*height*4).fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (x < 5 || x >= 95 || y < 5 || y >= 95 || (x >= 45 && x < 50 && y >= 10 && y < 90)) data.set([0,0,0,255],(y*width+x)*4);
  }
  const pixels = { width,height,data }, before = data.slice(), mask = imageBackgroundMask(pixels);
  assert.equal(mask[0],1); assert.equal(mask[50*width+47],0);
  const crop = cropImageBackgroundMask(pixels,width,height,{ x: 40,y: 20,width: 20,height: 60 },20,60);
  assert.ok(crop.every(value => value === 0));
  assert.deepEqual(data,before);
});

test('透明な無彩色の黒は白背景と同じ扱いにし、切り出しと縮小後も背景位置を対応させる', () => {
  const data = new Uint8ClampedArray(8*8*4).fill(255);
  for (let y = 0; y < 8; y++) data.set([0,0,0,255],y*8*4);
  data.set([0,0,0,0],7*4);
  const pixels = { width: 8,height: 8,data };
  const mask = imageBackgroundMask(pixels);
  assert.equal(mask[0],1); assert.equal(mask[7],0);
  assert.equal(imageBackgroundUsesContrast(pixels,mask),true);
  data.set([220,80,30,255],(4*8+4)*4);
  assert.equal(imageBackgroundUsesContrast(pixels,imageBackgroundMask(pixels)),false);
  assert.equal(imageBackgroundUsesContrast(pixels,new Uint8Array(64)),false);
  assert.deepEqual([...cropImageBackgroundMask(pixels,80,80,{ x: 0,y: 0,width: 20,height: 80 },2,2)], [1,0,1,0]);
});

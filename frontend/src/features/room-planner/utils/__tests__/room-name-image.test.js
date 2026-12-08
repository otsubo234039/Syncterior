import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ocrBorderInk } from '../room-name-image.js';

test('切り出し境界の罫線だけをマスクにし、独立した文字と元の画像を保つ',()=>{
  const w=80,h=60,pixels=new Uint8ClampedArray(w*h*4).fill(255);
  const ink=(x,y)=>pixels.set([20,20,20,255],(y*w+x)*4);
  for(let x=0;x<w;x++){ink(x,0);ink(x,h-1);}for(let y=0;y<h;y++){ink(0,y);ink(w-1,y);}
  for(let y=25;y<35;y++)for(let x=30;x<40;x++)ink(x,y);
  const before=pixels.slice(), mask=ocrBorderInk(pixels,w,h);
  assert.ok(mask);assert.equal(mask[0],1);assert.equal(mask[30*w+35],0);assert.deepEqual(pixels,before);
});

test('黒背景・透明な黒・色のある背景・無地や不正サイズは加工しない',()=>{
  const black=new Uint8ClampedArray(40*40*4);for(let i=3;i<black.length;i+=4)black[i]=255;
  assert.equal(ocrBorderInk(black,40,40),null);
  assert.equal(ocrBorderInk(new Uint8ClampedArray(40*40*4),40,40),null);
  const color=black.slice();for(let i=0;i<color.length;i+=4)color[i]=255;
  assert.equal(ocrBorderInk(color,40,40),null);
  assert.equal(ocrBorderInk(color.fill(255),40,40),null);
  for(const [w,h]of [[0,0],[NaN,4],[2049,1],[4,4]])assert.equal(ocrBorderInk(new Uint8Array(4),w,h),null);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { bearingFromPoint, isNorthDirection, normalizeBearing, relativeNorth } from '../north-direction.js';
import { newDrawing, encodeDrawing, decodeDrawingDocument } from '../drawing-document.js';
import { editFloorPlan } from '../floor-plan-edit.js';
import { calibrateFloorPlan } from '../floor-plan-calibration.js';
import { createRoomDocument, parseRoomDocument } from '../local-room-storage.js';
import { createRoomHistory } from '../room-history.js';

test('コンパスの上右下左から北の向きを求め、中央と不正な位置を拒否する', () => {
  assert.deepEqual([[0,-50],[50,0],[0,50],[-50,0]].map(p => bearingFromPoint(...p)), [0,90,180,270]);
  assert.equal(bearingFromPoint(30,-30),45);
  for (const p of [[0,0],[1,1],[NaN,20],[20,Infinity]]) assert.equal(bearingFromPoint(...p),null);
  assert.equal(normalizeBearing(-1),359); assert.equal(normalizeBearing(360),0);
  for (const invalid of [undefined,null,NaN,Infinity,-1,360,'90',true]) assert.equal(isNorthDirection(invalid),false);
  assert.ok(isNorthDirection(0)); assert.ok(isNorthDirection(359.999));
});

test('カメラの方位を引いて北向きを表示し、不正な角度は表示に使わない', () => {
  assert.equal(relativeNorth(0,90),270);
  assert.equal(relativeNorth(90,-90),180);
  assert.equal(relativeNorth(0,720),0);
  assert.equal(relativeNorth(undefined,0),null); assert.equal(relativeNorth(90,NaN),null);
});

test('北の未設定と0度を区別し、図面・個人配置・JSONとサイズ補正で維持する', () => {
  const plan = newDrawing(), next = editFloorPlan(plan,{type:'set-north',north:0});
  assert.equal(plan.north,undefined); assert.equal(next.north,0);
  assert.equal(editFloorPlan(next,{type:'set-north',north:0}),next);
  const loaded = decodeDrawingDocument(encodeDrawing(next,'north-drawing')).plan;
  assert.equal(loaded.north,0);
  assert.equal(calibrateFloorPlan(loaded,[[0,0],[.5,0]],6).north,0);
  const room = {planKey:'custom',customPlan:next,items:[]};
  assert.equal(parseRoomDocument(createRoomDocument(room,'north-drawing')).room.customPlan.north,0);
  assert.equal(editFloorPlan(next,{type:'set-north',north:null}).north,undefined);
  const history = createRoomHistory(); history.record(plan);
  const previous = history.undo(next); assert.equal(previous.north,undefined);
  assert.equal(history.redo(previous).north,0);
});

test('範囲外・不正な北方向を図面編集とファイルから受け入れない', () => {
  const plan = newDrawing();
  for (const north of [-1,360,NaN,Infinity,'45',undefined]) assert.equal(editFloorPlan(plan,{type:'set-north',north}),null);
  for (const north of [null,-1,360,'45',{}]) assert.throws(() => decodeDrawingDocument(JSON.stringify({version:1,plan:{...plan,north}})));
  assert.equal(decodeDrawingDocument(encodeDrawing(plan)).plan.north,undefined);
});

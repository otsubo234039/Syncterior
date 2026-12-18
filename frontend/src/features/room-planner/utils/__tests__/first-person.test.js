import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkingWorld, walkingStart, walkingStep, canWalk, walkingHeightLimits, walkingEyeHeight, walkingPositionAtHeight } from '../first-person.js';
const plan = { w:5, d:5, h:2.5 };
test('視線方向へ進み、左右移動と斜め移動の速さを揃える', () => {
  const world=walkingWorld('studio',plan), start=walkingStart(world);
  const ahead=walkingStep(world,start,0,1,0,.05), diagonal=walkingStep(world,start,0,1,1,.05);
  assert.equal(ahead[1],1.6); assert.ok(ahead[2]<0);
  assert.ok(Math.abs(Math.hypot(diagonal[0],diagonal[2])-Math.abs(ahead[2]))<1e-8);
  assert.ok(walkingStep(world,start,Math.PI/2,1,0,.05)[0]<0);
  assert.ok(walkingStep(world,start,0,0,1,.05)[0]>0);
  assert.deepEqual(walkingStep(world,start,0,0,0,.05),start);
  assert.deepEqual(walkingStep(world,start,0,1,0,NaN),start);
  assert.deepEqual(walkingStep(world,start,0,1,0,10),ahead);
});
test('外壁・回転した家具を避けて開始し、壁際では停止する', () => {
  const world=walkingWorld('studio',plan,[{x:0,z:0,w:1,d:1,h:1,rot:Math.PI/4}]);
  const start=walkingStart(world); assert.ok(start); assert.notDeepEqual(start,[0,1.6,0]);
  let position=start;
  for(let i=0;i<200;i++) position=walkingStep(world,position,0,0,1,.05);
  assert.ok(position[0]<plan.w/2-.15); assert.ok(canWalk(world,...[position[0],position[2]]));
  assert.equal(canWalk(world,0,0),false);
});
const custom = {w:5,d:5,h:2.5,wallThickness:.1,floors:[{points:[[0,0],[5,0],[5,5],[0,5]]}],walls:[{start:[0,2.5],end:[5,2.5],openings:[]}]};
test('薄い内壁をすり抜けず、扉の開口は通れる', () => {
  const world=walkingWorld('custom',custom); let position=[0,1.6,1];
  for(let i=0;i<60;i++) position=walkingStep(world,position,0,1,0,.05);
  assert.ok(position[2]>.19);
  const door=walkingWorld('custom',{...custom,walls:[{...custom.walls[0],openings:[{kind:'door',offset:2,width:1,height:2.1,bottom:0}]}]});
  position=[0,1.6,1]; for(let i=0;i<30;i++) position=walkingStep(door,position,0,1,0,.05);
  assert.ok(position[2]<-.5);
});
test('ラグや壁掛け家具の上は歩けるが、通常の家具は歩行を妨げる', () => {
  const rugOnly=walkingWorld('studio',plan,[{x:0,z:0,w:4,d:4,h:.04,rot:0,type:'rug'}]);
  assert.equal(canWalk(rugOnly,0,0),true);
  const windowOnly=walkingWorld('studio',plan,[{x:0,z:0,w:2,d:.06,h:1.2,rot:0,type:'window',wallMount:true}]);
  assert.equal(canWalk(windowOnly,0,0),true);
  const sofa=walkingWorld('studio',plan,[{x:0,z:0,w:2,d:1,h:.8,rot:0,type:'sofa'}]);
  assert.equal(canWalk(sofa,0,0),false);
});
test('凹形の床の外へ出ず、立てる場所がない場合は開始しない', () => {
  const world=walkingWorld('custom',{...custom,walls:[],floors:[{points:[[0,0],[5,0],[5,2],[2,2],[2,5],[0,5]]}]});
  assert.equal(canWalk(world,0,0),false); assert.ok(walkingStart(world));
  const blocked=walkingWorld('studio',plan,[{x:0,z:0,w:5,d:5,h:2,rot:0}]);
  assert.equal(walkingStart(blocked),null);
});


test('目の高さを0.2〜2.2mと天井の余白で制限し、低い部屋や不正な入力にも対応する', () => {
  assert.deepEqual(walkingHeightLimits(plan), {min:.2,max:2.2});
  assert.equal(walkingEyeHeight(plan),1.6);
  assert.equal(walkingEyeHeight(plan,0),.2);
  assert.equal(walkingEyeHeight(plan,3),2.2);
  for (const invalid of [NaN,Infinity,'1.2',null]) assert.equal(walkingEyeHeight(plan,invalid),1.6);
  assert.deepEqual(walkingHeightLimits({...plan,h:.5}),{min:.2,max:.35});
  assert.equal(walkingEyeHeight({...plan,h:.5}),.35);
  assert.equal(walkingEyeHeight({...plan,h:1.234},2),1.08);
});

test('目の高さだけを変更して現在地を維持し、元の位置・間取り・当たり判定を変更しない', () => {
  const world=walkingWorld('studio',plan), position=[.6,1.6,-.7];
  const before=structuredClone(world);
  assert.deepEqual(walkingPositionAtHeight(world,position,.8),[.6,.8,-.7]);
  assert.deepEqual(walkingPositionAtHeight(world,position,2.2),[.6,2.2,-.7]);
  assert.deepEqual(world,before); assert.deepEqual(position,[.6,1.6,-.7]);
  for (const invalid of [.19,2.21,NaN,Infinity,'1.2']) assert.equal(walkingPositionAtHeight(world,position,invalid),null);
  for (const invalid of [null,[],[0,1.6],[NaN,1.6,0]]) assert.equal(walkingPositionAtHeight(world,invalid,.8),null);
  assert.equal(walkingPositionAtHeight(world,[3,1.6,0],.8),null);
});

test('低い開口内で目の高さを上げて壁へ入り込まず、低い目線での移動にも開口の高さを使う', () => {
  const door=walkingWorld('custom',{...custom,walls:[{...custom.walls[0],openings:[{kind:'door',offset:2,width:1,height:1.1,bottom:0}]}]});
  const low={...door,eye:.8}, position=[0,.8,0];
  assert.ok(canWalk(low,0,0));
  assert.equal(walkingPositionAtHeight(low,position,1.2),null);
  assert.deepEqual(walkingPositionAtHeight(low,position,.6),[0,.6,0]);
  let walking=[0,.8,.5];
  for(let i=0;i<20;i++) walking=walkingStep(low,walking,0,1,0,.05);
  assert.ok(walking[2]<-.5);
  assert.equal(walking[1],.8);
});

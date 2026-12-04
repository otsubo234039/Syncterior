import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectDrawingRooms } from '../drawing-room-candidates.js';
import { furnitureRoomNames } from '../drawing-annotations.js';
const outline=[[0,0],[8,0],[8,6],[0,6]];
const walls=points=>points.map((start,i)=>({id:`w${i}`,start,end:points[(i+1)%points.length],openings:[]}));
const plan=extra=>({w:8,d:6,wallThickness:.1,floors:[{points:outline}],walls:walls(outline),...extra});

test('閉じた部屋と隣接する二室を検出し、入力を変更しない',()=>{
  const p=plan(); const before=structuredClone(p);
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[48]);assert.deepEqual(p,before);
  p.walls.push({start:[4,0],end:[4,6],openings:[{kind:'door',offset:2,width:1}]});
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[24,24]);
});
for(const [name,points,area] of [
  ['L字',[[0,0],[6,0],[6,2],[2,2],[2,6],[0,6]],20],
  ['斜めの壁',[[1,1],[7,1],[5,5],[1,5]],20],
]) test(`${name}の輪郭を面積を維持して検出する`,()=>{
  const candidates=detectDrawingRooms(plan({walls:walls(points)}));assert.equal(candidates.length,1);assert.equal(candidates[0].area,area);
});
test('扉相当の隙間と小さな欠けを推定内だけで補い、大きな欠落は閉じない',()=>{
  const p=plan();p.walls.splice(0,1,{start:[0,0],end:[3,0]},{start:[4,0],end:[8,0]});
  const before=structuredClone(p);assert.equal(detectDrawingRooms(p).length,1);assert.deepEqual(p,before);
  p.walls[0].end=[1,0];p.walls[1].start=[5,0];assert.deepEqual(detectDrawingRooms(p),[]);
});
test('交差や重複した壁・行き止まりを分割して有界面だけを候補にする',()=>{
  const p=plan();p.walls.push(...walls(outline),{start:[4,0],end:[4,6]},{start:[0,3],end:[8,3]},{start:[1,0],end:[1,1]});
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[12,12,12,12]);
});
test('候補なし・不正壁・床外・穴を持つ輪郭で不正な部屋を出さない',()=>{
  assert.deepEqual(detectDrawingRooms(plan({walls:[]})),[]);
  assert.deepEqual(detectDrawingRooms(plan({walls:[{start:[NaN,0],end:[1,0]}]})),[]);
  assert.deepEqual(detectDrawingRooms(plan({floors:[{points:[[1,1],[2,1],[2,2],[1,2]]}]})),[]);
  const p=plan();p.walls.push(...walls([[2,2],[3,2],[3,3],[2,3]]));
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[1]);
});
test('家具の回転外形が登録範囲内にあるときだけ部屋名を導出する',()=>{
  const p=plan({annotations:{rooms:[{name:'居間',points:[[2,1],[6,1],[6,5],[2,5]]}]}});
  const item={x:0,z:0,w:2,d:1,rot:Math.PI/4};
  assert.deepEqual(furnitureRoomNames(item,p),['居間']);
  assert.deepEqual(furnitureRoomNames({...item,x:2},p),[]);
  assert.deepEqual(furnitureRoomNames({...item,x:NaN},p),[]);
  assert.deepEqual(furnitureRoomNames(item,plan()),[]);
  assert.deepEqual(furnitureRoomNames({...item,x:1,rot:0},p),['居間']);
});
test('凹部をまたぐ家具を所属扱いせず、重複部屋名を一度だけ表示する',()=>{
  const room={name:'L字の部屋',points:[[0,0],[6,0],[6,2],[2,2],[2,6],[0,6]]};
  const p=plan({annotations:{rooms:[room,structuredClone(room)]}});
  assert.deepEqual(furnitureRoomNames({x:-3,z:-2,w:1,d:1,rot:0},p),['L字の部屋']);
  assert.deepEqual(furnitureRoomNames({x:0,z:0,w:4,d:4,rot:0},p),[]);
});
test('逆向きの壁でも同じ面積を検出し、候補の最小面積と補完距離の境界を守る',()=>{
  const reversed=plan({walls:walls(outline).map(w=>({...w,start:w.end,end:w.start}))});
  assert.deepEqual(detectDrawingRooms(reversed).map(c=>c.area),[48]);
  for(const [size,count] of [[.5,1],[.49,0]]) {
    assert.equal(detectDrawingRooms(plan({walls:walls([[1,1],[1+size,1],[1+size,1+size],[1,1+size]])})).length,count);
  }
  for(const [gap,count] of [[1.2,1],[1.21,0]]) {
    const p=plan();p.walls.splice(0,1,{start:[0,0],end:[3,0]},{start:[3+gap,0],end:[8,0]});
    assert.equal(detectDrawingRooms(p).length,count);
  }
});

test('角で両方の壁端が離れていても、前方の仮交点まで推定内だけで延長する',()=>{
  const p=plan({walls:[{start:[1,.5],end:[7,.5]},{start:[7.5,1],end:[7.5,5]},{start:[7,5.5],end:[1,5.5]},{start:[.5,5],end:[.5,1]}]});
  const before=structuredClone(p);
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[35]);assert.deepEqual(p,before);
});

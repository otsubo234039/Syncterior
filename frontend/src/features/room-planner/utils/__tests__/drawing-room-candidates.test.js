import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectDrawingRooms } from '../drawing-room-candidates.js';
import { furnitureRoomNames, isRoomOutline } from '../drawing-annotations.js';
import { pointInRoom } from '../room-name-candidates.js';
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
  for(const [gap,count] of [[2.4,1],[2.41,0]]) {
    const p=plan();p.walls.splice(0,1,{start:[0,0],end:[3,0]},{start:[3+gap,0],end:[8,0]});
    assert.equal(detectDrawingRooms(p).length,count);
  }
});

test('角で両方の壁端が離れていても、前方の仮交点まで推定内だけで延長する',()=>{
  const p=plan({walls:[{start:[1,.5],end:[7,.5]},{start:[7.5,1],end:[7.5,5]},{start:[7,5.5],end:[1,5.5]},{start:[.5,5],end:[.5,1]}]});
  const before=structuredClone(p);
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[35]);assert.deepEqual(p,before);
});

test('同一直線で向き合う壁端は広い引き戸を補い、垂直壁への大きな飛びや平行な別壁は結ばない',()=>{
  const p=plan();p.walls.splice(0,1,{start:[0,0],end:[2,0]},{start:[4,0],end:[8,0]});
  const before=structuredClone(p);
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[48]); assert.deepEqual(p,before);
  const corner=plan({walls:[{start:[0,0],end:[5.9,0]},...walls(outline).slice(1)]});
  assert.deepEqual(detectDrawingRooms(corner),[]);
  const parallel=plan({walls:[{start:[0,0],end:[2,0]},{start:[4,.3],end:[8,.3]},...walls(outline).slice(1)]});
  assert.deepEqual(detectDrawingRooms(parallel),[]);
});

test('隣接する二室の仕切りに2mの開口があっても、隣室を含めた一室に結合しない',()=>{
  const p=plan();
  p.walls.push({start:[4,0],end:[4,2]},{start:[4,4],end:[4,6]});
  const before=structuredClone(p);
  assert.deepEqual(detectDrawingRooms(p).map(c=>c.area),[24,24]);
  assert.deepEqual(p,before);
});

test('壁厚内の小さい壁心のずれを補い、薄い壁や離れた平行壁を同じ線にまとめない',()=>{
  const p=plan();p.walls.splice(0,1,{start:[0,0],end:[2,0],thicknessRatio:1},{start:[4,.04],end:[8,.04],thicknessRatio:1});
  const before=structuredClone(p), candidates=detectDrawingRooms(p);
  assert.equal(candidates.length,1);assert.ok(Math.abs(candidates[0].area-48)<.3);assert.deepEqual(p,before);
  p.walls[0].thicknessRatio=.1;p.walls[1].thicknessRatio=.1;
  assert.deepEqual(detectDrawingRooms(p),[]);
});

test('登録済みの部屋と同一・包含・交差する候補を除き、辺だけを共有する隣室を残す',()=>{
  const p=plan();p.walls.push({start:[4,0],end:[4,6]});
  const left=[[0,0],[4,0],[4,6],[0,6]];
  for(const points of [left,[[1,1],[2,1],[2,2],[1,2]],[[0,0],[4,0],[4,1],[0,1]]]) {
    p.annotations={rooms:[{name:'登録済み',points}]};
    const before=structuredClone(p), result=detectDrawingRooms(p);
    assert.equal(result.length,1);assert.ok(result[0].points.every(([x])=>x>=4));assert.deepEqual(p,before);
  }
  p.annotations.rooms=[{name:'両室をまたぐ',points:[[3,1],[5,1],[5,2],[3,2]]}];
  assert.deepEqual(detectDrawingRooms(p),[]);
  p.annotations.rooms=[];assert.equal(detectDrawingRooms(p).length,2);
});

test('凹形の登録範囲の外接矩形だけが重なる候補を除外しない',()=>{
  const ring=[[3,3],[4,3],[4,4],[3,4]];
  const p=plan({walls:walls(ring),annotations:{rooms:[{name:'L字',points:[[0,0],[6,0],[6,2],[2,2],[2,6],[0,6]]}]}});
  assert.equal(detectDrawingRooms(p).length,1);
});

test('重複する壁心のずれで補完先が途切れていても、壁厚内だけで接続する',()=>{
  for (const [offset,count] of [[.04,1],[.05,1],[.051,0]]) {
    const p=plan();
    p.walls[1].end=[8,5];
    p.walls.push({start:[6,6-offset],end:[8,6-offset],openings:[]});
    const before=structuredClone(p), result=detectDrawingRooms(p);
    assert.equal(result.length,count,`中心線のずれ ${offset}m`);
    if(count) {
      assert.ok(result[0].area>47.8 && result[0].area<=48);
      assert.ok(isRoomOutline(p,result[0].points));
    }
    assert.deepEqual(p,before);
  }
});

test('重複壁の補完でも薄い壁の厚さ倍率を使い、離れた壁を結ばない',()=>{
  const p=plan();p.walls[1].end=[8,5];
  p.walls.push({start:[6,5.96],end:[8,5.96],thicknessRatio:.1,openings:[]});
  assert.deepEqual(detectDrawingRooms(p),[]);
});

test('壁の交点に生じた1mmの辺で部屋全体を捨てず、有効な輪郭へ簡略化する',()=>{
  const p=plan({walls:[{start:[0,0],end:[4,0]},{start:[3,.001],end:[8,.001]},...walls(outline).slice(1)]});
  const result=detectDrawingRooms(p);
  assert.equal(result.length,1);
  assert.ok(isRoomOutline(p,result[0].points));
  assert.ok(Math.abs(result[0].area-48)<.01);
});

test('扉を登録した報告図面のLDKを検出し、隣室や壁・扉・保存データを変更しない',()=>{
  const p=JSON.parse(readFileSync(new URL('../../../../../e2e/fixtures/floor-plans/issue-158-plan.json',import.meta.url),'utf8'));
  const before=structuredClone(p);
  for (const walls of [p.walls,p.walls.toReversed(),p.walls.map(w=>({...w,start:w.end,end:w.start}))]) {
    const result=detectDrawingRooms({...p,walls});
    const ldk=result.filter(c=>[[3,12],[6,13],[9,14.5]].every(point=>pointInRoom(point,c.points)));
    assert.equal(ldk.length,1);
    assert.ok(ldk[0].area>27 && ldk[0].area<28);
    assert.equal(pointInRoom([6,10],ldk[0].points),false);
    assert.ok(result.every(c=>isRoomOutline(p,c.points)));
  }
  assert.deepEqual(p,before);
});

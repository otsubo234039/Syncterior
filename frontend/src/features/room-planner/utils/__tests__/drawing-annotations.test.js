import test from 'node:test';
import assert from 'node:assert/strict';
import { newDrawing, encodeDrawing, decodeDrawing, createDrawingStorage } from '../drawing-document.js';
import { editFloorPlan } from '../floor-plan-edit.js';
import { isFloorPlan, polygonArea, resizeFloorPlan, wallLength, wallPieces } from '../floor-plan.js';
import { drawingDistance, isRoomOutline, roomLabelPoint } from '../drawing-annotations.js';
import { calibrateFloorPlan } from '../floor-plan-calibration.js';
import { createRoomDocument, parseRoomDocument } from '../local-room-storage.js';
import { createRoomSession } from '../room-session.js';

const outline = [[1,1],[5,1],[5,2],[3,2],[3,4],[1,4]];
function annotated() {
  let plan = editFloorPlan(newDrawing(), { type: 'add-room-annotation', id: 'room1', name: '居間', points: outline });
  return editFloorPlan(plan, { type: 'add-dimension', id: 'dim1', start: [1,1], end: [4,5] });
}

test('斜めの2点の実寸距離を測るだけでは元の形状・注釈を変更しない', () => {
  const plan = newDrawing(), before = structuredClone(plan);
  assert.equal(drawingDistance(plan, [[1,1],[4,5]]), 5);
  assert.equal(drawingDistance(plan, [[0,0],[.02,0]]), .02);
  for (const points of [[], [[0,0]], [[0,0],[0,0]], [[0,0],[.019,0]], [[-1,0],[2,2]], [[0,0],[9,0]], [[NaN,0],[1,1]], [[0,0],[Infinity,1]], [[0],[1,1]]]) {
    assert.equal(drawingDistance(plan, points), null);
  }
  assert.deepEqual(plan, before);
  for (const invalid of [null, {}, { w: Infinity, d: 6 }, { w: 8, d: 0 }]) {
    assert.equal(drawingDistance(invalid, [[0,0],[1,1]]), null);
  }
});

test('部屋の範囲と寸法線は床・壁から独立し、部屋名と凹形の実面積を保持する', () => {
  const plan = annotated();
  assert.equal(isFloorPlan(plan), true);
  assert.equal(plan.annotations.rooms[0].name, '居間');
  assert.equal(polygonArea(outline), 8);
  assert.equal(wallLength(plan.annotations.dimensions[0]), 5);
  assert.equal(polygonArea(plan.floors[0].points), 48);
  assert.deepEqual(plan.walls, []);
  assert.equal(isRoomOutline(plan, outline), true);
  assert.equal(isRoomOutline(plan, [[0,0],[2,2],[2,0],[0,2]]), false);
  assert.equal(isRoomOutline(plan, [[0,0],[9,0],[0,2]]), false);
  const [x, y] = roomLabelPoint([[0,0],[6,0],[6,1],[1,1],[1,6],[0,6]]);
  assert.ok(x > .5 && x < .7 && y > .5 && y < .7);
});

test('部屋名と寸法線の端点を編集・削除し、同じ値や再削除を区別する', () => {
  const plan = annotated(), before = structuredClone(plan);
  const renamed = editFloorPlan(plan, { type: 'rename-room', kind: 'rooms', annotationId: 'room1', name: '寝室' });
  assert.equal(renamed.annotations.rooms[0].name, '寝室');
  assert.equal(editFloorPlan(plan, { type: 'rename-room', kind: 'rooms', annotationId: 'room1', name: '室'.repeat(11) }), null);
  assert.equal(editFloorPlan(plan, { type: 'rename-room', kind: 'rooms', annotationId: 'room1', name: '居間' }), plan);
  assert.equal(editFloorPlan(plan, { type: 'add-room-annotation', id: 'room1', name: '居間', points: outline }), null);
  const moved = editFloorPlan(plan, { type: 'move-annotation-point', kind: 'dimensions', annotationId: 'dim1', side: 'end', point: [1,5] });
  assert.equal(wallLength(moved.annotations.dimensions[0]), 4);
  assert.equal(editFloorPlan(plan, { type: 'move-annotation-point', kind: 'dimensions', annotationId: 'dim1', side: 'end', point: [1,1] }), null);
  assert.equal(editFloorPlan(plan, { type: 'move-annotation-point', kind: 'dimensions', annotationId: 'dim1', side: 'other', point: [2,2] }), null);
  const roomMoved = editFloorPlan(plan, { type: 'move-annotation-point', kind: 'rooms', annotationId: 'room1', index: 0, point: [.5,1] });
  assert.deepEqual(roomMoved.annotations.rooms[0].points[0], [.5,1]);
  for (const index of [-1, .5, 64]) assert.equal(editFloorPlan(plan, { type: 'move-annotation-point', kind: 'rooms', annotationId: 'room1', index, point: [2,2] }), null);
  const removed = editFloorPlan(plan, { type: 'remove-annotation', kind: 'dimensions', annotationId: 'dim1' });
  assert.deepEqual(removed.annotations.dimensions, []);
  assert.equal(editFloorPlan(removed, { type: 'remove-annotation', kind: 'dimensions', annotationId: 'dim1' }), null);
  assert.equal(editFloorPlan(plan, { type: 'remove-annotation', kind: '__proto__', annotationId: 'dim1' }), null);
  assert.deepEqual(plan, before);
});

for (const [name, mutate] of [
  ['空の部屋名', a => { a.rooms[0].name = ' '; }],
  ['11文字の部屋名', a => { a.rooms[0].name = '室'.repeat(11); }],
  ['部屋と寸法線の重複ID', a => { a.dimensions[0].id = a.rooms[0].id; }],
  ['床と注釈の重複ID', a => { a.rooms[0].id = 'floor'; }],
  ['部屋の自己交差', a => { a.rooms[0].points = [[0,0],[2,2],[2,0],[0,2]]; }],
  ['部屋の頂点数超過', a => { a.rooms[0].points = Array(65).fill([1,1]); }],
  ['範囲外の部屋', a => { a.rooms[0].points[0] = [-1,1]; }],
  ['寸法線の不正値', a => { a.dimensions[0].start[0] = Infinity; }],
  ['近すぎる端点', a => { a.dimensions[0].end = [1.019,1]; }],
  ['注釈の未知フィールド', a => { a.image = 'data:'; }],
  ['寸法線の未知フィールド', a => { a.dimensions[0].length = 5; }],
  ['欠落した配列', a => { delete a.rooms; }],
  ['部屋数超過', a => { a.rooms = Array.from({ length: 101 }, (_, i) => ({ ...a.rooms[0], id: `room-${i}` })); }],
  ['寸法線数超過', a => { a.dimensions = Array.from({ length: 201 }, (_, i) => ({ ...a.dimensions[0], id: `dim-${i}` })); }],
]) test(`${name}を含む注釈を保存前に拒否する`, () => {
  const plan = structuredClone(annotated()); mutate(plan.annotations);
  assert.equal(isFloorPlan(plan), false); assert.throws(() => encodeDrawing(plan));
});

test('注釈の件数上限・部屋名10文字・図面の端を受け入れる', () => {
  const plan = annotated();
  plan.annotations.rooms = Array.from({ length: 100 }, (_, i) => ({ id: `room-${i}`, name: '室'.repeat(10), points: [[0,0],[8,0],[8,6],[0,6]] }));
  plan.annotations.dimensions = Array.from({ length: 200 }, (_, i) => ({ id: `dim-${i}`, start: [0,0], end: [8,6] }));
  assert.equal(isFloorPlan(plan), true);
});

test('部屋名の追加では10文字を超える名前を拒否する', () => {
  const plan = annotated();
  assert.equal(editFloorPlan(plan, { type: 'add-room-annotation', id: 'room2', name: '室'.repeat(11), points: outline }), null);
});

test('注釈を図面保存・JSON・個人配置で往復し、旧図面も変更せず読み込む', () => {
  const plan = annotated();
  assert.deepEqual(decodeDrawing(encodeDrawing(plan)), plan);
  assert.deepEqual(decodeDrawing(encodeDrawing(newDrawing())), newDrawing());
  const room = { planKey: 'custom', customPlan: plan, items: [] };
  assert.deepEqual(parseRoomDocument(JSON.parse(JSON.stringify(createRoomDocument(room)))).room, room);
  let raw;
  const store = createDrawingStorage(() => ({ getItem: () => raw, setItem: (_, value) => { raw = value; } }));
  assert.equal(store.save(plan).error, ''); assert.deepEqual(store.load().plan, plan);
});

test('寸法変更と一辺での補正は注釈の座標を追随させ、距離・面積を再計算する', () => {
  const plan = annotated(), before = structuredClone(plan);
  const resized = resizeFloorPlan(plan, 16, 12);
  assert.equal(wallLength(resized.annotations.dimensions[0]), 10);
  assert.equal(polygonArea(resized.annotations.rooms[0].points), 32);
  const calibrated = calibrateFloorPlan(plan, [[0,0],[1,0]], 16);
  assert.deepEqual(calibrated.annotations, resized.annotations);
  assert.equal(calibrated.h, plan.h);
  assert.deepEqual(plan, before);
});

test('注釈を付けても壁の描画・家具判定用の形状を変えず、共有APIへ送信しない', async () => {
  const plan = annotated(); plan.walls = [{ id: 'wall1', start: [0,0], end: [8,0], openings: [] }];
  const { annotations, ...shape } = plan;
  assert.deepEqual(wallPieces(plan.walls[0], plan), wallPieces(shape.walls[0], shape));
  let sent = 0;
  const session = createRoomSession({ initialRoom: { planKey: 'custom', customPlan: plan, items: [] }, api: { configured: true, create: () => { sent++; } } });
  session.start(); assert.equal(await session.share(), null); assert.equal(sent, 0); session.stop();
});

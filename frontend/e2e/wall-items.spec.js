import { test, expect } from './fixtures/test.js';
import { addCatalogItem, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { seedEditablePlan, savedPlan, pickEditPoint } from './fixtures/plan-edit.js';
import { generateDrawing } from './fixtures/workspace.js';

// 開口アイテムを平面図上でドラッグする。from/toはviewBox座標（部屋中心が0）。
// モバイルでは上部ツールバーが壁際を覆うことがあるため、実座標からの合成
// ポインタイベントで実ドラッグと同じ経路（point→moveItem→開口offset）を検証する。
const dragPlanItem = (page, label, from, to) => page.evaluate(([aria, fx, fz, tx, tz]) => {
  const svg = document.querySelector('svg.plan-view');
  const matrix = svg.getScreenCTM();
  const a = new DOMPoint(fx, fz).matrixTransform(matrix);
  const b = new DOMPoint(tx, tz).matrixTransform(matrix);
  const g = document.querySelector(`g[aria-label="${aria}"]`);
  if (!g) return false;
  const proto = Element.prototype;
  const originals = [proto.setPointerCapture, proto.releasePointerCapture, proto.hasPointerCapture];
  proto.setPointerCapture = function () {};
  proto.releasePointerCapture = function () {};
  proto.hasPointerCapture = function () { return false; };
  try {
    const base = { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true };
    g.dispatchEvent(new PointerEvent('pointerdown', { ...base, button: 0, buttons: 1, clientX: a.x, clientY: a.y }));
    for (let i = 1; i <= 8; i += 1) {
      svg.dispatchEvent(new PointerEvent('pointermove', { ...base, buttons: 1,
        clientX: a.x + (b.x - a.x) * i / 8, clientY: a.y + (b.y - a.y) * i / 8 }));
    }
    svg.dispatchEvent(new PointerEvent('pointerup', { ...base, button: 0, buttons: 0, clientX: b.x, clientY: b.y }));
    return true;
  } finally {
    [proto.setPointerCapture, proto.releasePointerCapture, proto.hasPointerCapture] = originals;
  }
}, [label, from.x, from.z, to.x, to.z]);

// 壁に沿った位置along（壁のstartからの距離）の図面座標を平面図のviewBox座標へ変換する。
const wallPoint = (wall, length, along, plan) => ({
  x: wall.start[0] + (wall.end[0] - wall.start[0]) * along / length - plan.w / 2,
  z: wall.start[1] + (wall.end[1] - wall.start[1]) * along / length - plan.d / 2,
});

const doorOpening = async page => {
  const saved = await savedPlan(page);
  const wall = saved.room.customPlan.walls.find(w => w.openings?.some(o => o.kind === 'door'));
  const opening = wall.openings.find(o => o.kind === 'door');
  return { wall, opening, plan: saved.room.customPlan,
    length: Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]) };
};

test('プリセット間取りに壁家具を置くと図面データへ変換され、平面図の壁として選択・削除できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, '仕切り壁');
  await expect(page.getByRole('heading', { name: '仕切り壁' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.room.planKey).toBe('custom');
  expect(saved.room.customPlan.walls).toHaveLength(5);
  expect(saved.room.items.filter(item => item.wallBacked)).toHaveLength(1);

  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const wall = page.getByRole('button', { name: '仕切り壁を選択', exact: true });
  await expect(wall).toHaveAttribute('aria-label', '仕切り壁を選択');
  // 壁の線は高さ0のためPlaywrightの表示判定を通らない。実際のクリックはstroke上で有効。
  await wall.dispatchEvent('click');
  await expect(page.getByRole('heading', { name: '仕切り壁' })).toBeVisible();
  await page.getByRole('button', { name: '選択を削除', exact: true }).click();

  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(after.room.customPlan.walls).toHaveLength(4);
  expect(after.room.items.filter(item => item.wallBacked)).toHaveLength(0);
});

test('扉は図面の開口として配置され、開閉・サイズ変更できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, '扉');
  await expect(page.getByRole('heading', { name: '扉' })).toBeVisible();

  // カタログの扉は壁に付くアイテムではなく、図面の壁の開口として保存される。
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.room.planKey).toBe('custom');
  expect(saved.room.items.filter(item => item.type === 'door')).toHaveLength(0);
  const openingOf = room => room.customPlan.walls.flatMap(wall => wall.openings).find(o => o.kind === 'door');
  expect(openingOf(saved.room)).toMatchObject({ width: expect.closeTo(.9, 1), height: 2, bottom: 0 });

  await page.getByLabel('扉の開閉', { exact: true }).check();
  await expect.poll(async () => page.evaluate(() => {
    const room = JSON.parse(localStorage.getItem('syncterior.personal-room')).room;
    return room.customPlan.walls.flatMap(wall => wall.openings).find(o => o.kind === 'door')?.open;
  })).toBe(true);

  // 高さを変えても開口は床から（bottom=0）で、扉は床に接したままになる。
  await page.getByLabel('家具の高さ (H)', { exact: true }).fill('1.8');
  await expect.poll(async () => page.evaluate(() => {
    const room = JSON.parse(localStorage.getItem('syncterior.personal-room')).room;
    const opening = room.customPlan.walls.flatMap(wall => wall.openings).find(o => o.kind === 'door');
    return opening && { height: opening.height, bottom: opening.bottom };
  })).toEqual({ height: 1.8, bottom: 0 });
});

test('ガラス引き戸は図面の開口として配置され、開閉できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'ガラス引き戸');
  await expect(page.getByRole('heading', { name: 'ガラス引き戸' })).toBeVisible();

  // カタログのガラス引き戸も壁に付くアイテムではなく、図面の壁の開口として保存される。
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.room.planKey).toBe('custom');
  expect(saved.room.items.filter(item => item.type === 'glassdoor')).toHaveLength(0);
  const opening = saved.room.customPlan.walls.flatMap(wall => wall.openings).find(o => o.kind === 'glassdoor');
  expect(opening).toMatchObject({ width: expect.closeTo(1.8, 1), height: 2, bottom: 0 });

  await page.getByLabel('ガラス引き戸の開閉', { exact: true }).check();
  await expect.poll(async () => page.evaluate(() => {
    const room = JSON.parse(localStorage.getItem('syncterior.personal-room')).room;
    return room.customPlan.walls.flatMap(wall => wall.openings).find(o => o.kind === 'glassdoor')?.open;
  })).toBe(true);
});

test('図面の扉・窓・玄関扉の開口が配置モードでアイテムとして表示され、削除で開口が消える', async ({ page }) => {
  const sofa = { id: 'big-sofa', type: 'sofa', name: 'ソファ', w: 2.2, d: 1.1, h: .8, x: 0, z: 0, rot: 0, color: '#9a8f80' };
  await seedEditablePlan(page, [sofa]); await page.goto('/planner');
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await page.getByRole('button', { name: '扉を追加', exact: true }).click();
  await pickEditPoint(page, [3,1]); await pickEditPoint(page, [4,1]);
  await page.getByRole('button', { name: '窓を追加', exact: true }).click();
  await pickEditPoint(page, [5,1]); await pickEditPoint(page, [6,1]);
  await page.getByRole('button', { name: '玄関扉を追加', exact: true }).click();
  await pickEditPoint(page, [1.5,1]); await pickEditPoint(page, [2.5,1]);
  await page.getByRole('button', { name: 'ガラス引き戸追加', exact: true }).click();
  await pickEditPoint(page, [6.2,1]); await pickEditPoint(page, [7,1]);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await generateDrawing(page);

  // 開口は図面が正本で、配置モードでは参照アイテムとして平面図・一覧に現れる。
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(page.getByRole('button', { name: '扉を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '窓を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '玄関扉を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ガラス引き戸を選択', exact: true })).toBeVisible();

  // 玄関扉（幅1.0m）より大きいソファは搬入できない旨の注意が出る。
  await page.getByRole('button', { name: 'ソファを選択', exact: true }).click();
  await expect(page.getByText('玄関扉（幅1.0m・高さ2.0m）より大きいため、部屋に搬入できない可能性があります。', { exact: true })).toBeVisible();

  // モバイルでは平面図の一部が操作ボタンに重なるため、一覧から選択する。
  const placed = page.getByRole('region', { name: '配置中の家具' });

  // 玄関扉も扉と同じく幅・高さを変更でき、注意文の寸法も追随する。
  await placed.getByRole('button', { name: /^玄関扉を選択/ }).click();
  await page.getByLabel('家具の幅 (W)', { exact: true }).fill('0.9');
  await page.getByLabel('家具の高さ (H)', { exact: true }).fill('1.5');
  await expect.poll(async () => {
    const opening = (await savedPlan(page)).room.customPlan.walls
      .flatMap(wall => wall.openings).find(entry => entry.kind === 'entrance');
    return opening && { width: opening.width, height: opening.height };
  }).toEqual({ width: expect.closeTo(.9, 1), height: expect.closeTo(1.5, 1) });
  await page.getByRole('button', { name: 'ソファを選択', exact: true }).click();
  await expect(page.getByText('玄関扉（幅0.9m・高さ1.5m）より大きいため、部屋に搬入できない可能性があります。', { exact: true })).toBeVisible();

  // 扉は開閉でき、幅を広げても壁に沿った左端の位置は維持される。
  await placed.getByRole('button', { name: /^扉を選択/ }).click();
  await page.getByLabel('扉の開閉', { exact: true }).check();
  await page.getByLabel('家具の幅 (W)', { exact: true }).fill('1.8');
  await expect.poll(async () => {
    const door = (await savedPlan(page)).room.customPlan.walls
      .flatMap(wall => wall.openings).find(opening => opening.kind === 'door');
    return door && { width: door.width, open: door.open, offset: door.offset };
  }).toEqual({ width: 1.8, open: true, offset: expect.closeTo(2, 1) });

  await placed.getByRole('button', { name: /^窓を選択/ }).click();
  await expect(page.getByText('図面の開口に連動しています', { exact: false })).toBeVisible();

  // 開口アイテムの高さ変更は図面側の開口へ反映される。
  await page.getByLabel('家具の高さ (H)', { exact: true }).fill('1.4');
  await expect.poll(async () => {
    const saved = await savedPlan(page);
    return saved.room.customPlan.walls.flatMap(wall => wall.openings)
      .find(opening => opening.kind === 'window')?.height;
  }).toBeCloseTo(1.4, 1);

  await page.getByRole('button', { name: '選択を削除', exact: true }).click();

  await expect.poll(async () => {
    const saved = await savedPlan(page);
    return saved.room.customPlan.walls.flatMap(wall => wall.openings)
      .filter(opening => opening.kind === 'window').length;
  }).toBe(0);
  const saved = await savedPlan(page);
  const openings = saved.room.customPlan.walls.flatMap(wall => wall.openings);
  expect(openings.filter(opening => opening.kind === 'door')).toHaveLength(1);
  expect(openings.filter(opening => opening.kind === 'entrance')).toHaveLength(1);
  expect(openings.filter(opening => opening.kind === 'glassdoor')).toHaveLength(1);
});

test('配置した扉は平面図で壁に沿って動かせ、図面の開口へ反映される', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, '扉');
  await expect(page.getByRole('heading', { name: '扉' })).toBeVisible();

  const before = await doorOpening(page);

  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const along = before.opening.offset + before.opening.width / 2;
  const dist = Math.min(.4, (before.length - before.opening.width) / 2);
  const from = wallPoint(before.wall, before.length, along, before.plan);
  const to = wallPoint(before.wall, before.length, along + dist, before.plan);
  expect(await dragPlanItem(page, '扉を選択', from, to)).toBe(true);

  const after = await doorOpening(page);
  expect(after.opening.offset).not.toBeCloseTo(before.opening.offset, 3);
  expect(after.opening.offset).toBeGreaterThanOrEqual(0);
  expect(after.opening.offset + after.opening.width).toBeLessThanOrEqual(after.length + 1e-6);

  // ドラッグ先が別の壁に近ければ、開口ごとその壁へ移る。
  const target = after.plan.walls.find(wall => wall.id !== after.wall.id);
  const targetLength = Math.hypot(target.end[0] - target.start[0], target.end[1] - target.start[1]);
  const movedAlong = after.opening.offset + after.opening.width / 2;
  const from2 = wallPoint(after.wall, after.length, movedAlong, after.plan);
  const to2 = wallPoint(target, targetLength, targetLength / 2, after.plan);
  expect(await dragPlanItem(page, '扉を選択', from2, to2)).toBe(true);

  const moved = await doorOpening(page);
  expect(moved.wall.id).toBe(target.id);
  expect(moved.opening.width).toBeCloseTo(after.opening.width, 3);
  expect(moved.opening.height).toBe(after.opening.height);
  expect(moved.opening.offset).toBeGreaterThanOrEqual(0);
  expect(moved.opening.offset + moved.opening.width).toBeLessThanOrEqual(moved.length + 1e-6);

  // 配置モードでの移動は図面モードへそのまま反映される。
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.getByRole('region', { name: '図面の編集' })).toBeVisible();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const doc = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')));
  const docWall = doc.plan.walls.find(wall => wall.openings?.some(o => o.kind === 'door'));
  const docOpening = docWall.openings.find(o => o.kind === 'door');
  expect(docWall.id).toBe(moved.wall.id);
  expect(docOpening.offset).toBeCloseTo(moved.opening.offset, 3);
});

test('ガラス引き戸も平面図で壁に沿って動かせる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'ガラス引き戸');
  await expect(page.getByRole('heading', { name: 'ガラス引き戸' })).toBeVisible();

  const saved = await savedPlan(page);
  const wall = saved.room.customPlan.walls.find(w => w.openings?.some(o => o.kind === 'glassdoor'));
  const opening = wall.openings.find(o => o.kind === 'glassdoor');
  const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
  const plan = saved.room.customPlan;
  const before = opening.offset;

  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const along = opening.offset + opening.width / 2;
  const dist = Math.min(.4, (length - opening.width) / 2);
  expect(await dragPlanItem(page, 'ガラス引き戸を選択',
    wallPoint(wall, length, along, plan), wallPoint(wall, length, along + dist, plan))).toBe(true);

  const after = await savedPlan(page);
  const moved = after.room.customPlan.walls.flatMap(w => w.openings).find(o => o.kind === 'glassdoor');
  expect(moved.offset).not.toBeCloseTo(before, 3);
});

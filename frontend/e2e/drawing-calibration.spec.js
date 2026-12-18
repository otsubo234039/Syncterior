import { test, expect } from './fixtures/test.js';
import { editablePlan, seedEditablePlan, savedPlan, pickEditPoint, importDrawingImage } from './fixtures/plan-edit.js';
import { reloadPlanner } from './fixtures/workspace.js';

const panel = page => page.getByRole('region', { name: '図面全体のサイズ補正', exact: true });
const apply = page => panel(page).getByRole('button', { name: '図面全体に補正を適用', exact: true }).click();

test('取り込み後の下絵上の2点から全体を補正し、再適用・Undo・Redo・保存と再読み込みを扱う', async ({ page }) => {
  await page.goto('/planner'); await importDrawingImage(page);
  const before = await savedPlan(page), plan = before.room.customPlan;
  await page.getByRole('button', { name: '図面全体のサイズを補正', exact: true }).click();
  await pickEditPoint(page, [plan.w * .25, plan.d * .5]);
  await pickEditPoint(page, [plan.w * .75, plan.d * .5]);
  // 画面座標への投影・クリックで丸めが生じるため、実際に選んだ点間を1.5倍にする。
  const [first, second] = await Promise.all([1, 2].map(index =>
    page.getByRole('button', { name: `計測点${index}`, exact: true }).evaluate(node => {
      return node.getAttribute('transform').match(/^translate\(([^ ]+) ([^)]+)\)$/).slice(1).map(Number);
    })));
  const target = Math.hypot(second[0] - first[0], second[1] - first[1]) * 1.5;
  await panel(page).getByLabel('実測した長さ (m)', { exact: true }).fill(String(target));
  await apply(page);
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.w).toBeCloseTo(plan.w * 1.5, 8);
  const corrected = await savedPlan(page);
  expect(corrected.drawingId).toBe(before.drawingId);
  expect(corrected.room.customPlan.h).toBe(plan.h);
  await expect(page.locator('.floor-edit-drawing image')).toHaveAttribute('width', String(corrected.room.customPlan.w));
  await apply(page);
  await expect(panel(page).getByRole('status')).toContainText('指定したサイズに一致');
  expect(await savedPlan(page)).toEqual(corrected);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(async () => (await savedPlan(page)).room.customPlan).toEqual(plan);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect.poll(async () => (await savedPlan(page)).room.customPlan).toEqual(corrected.room.customPlan);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await reloadPlanner(page);
  expect((await savedPlan(page)).room.customPlan).toEqual(corrected.room.customPlan);
});

test('登録済みの部屋の帖数から全体を補正し、輪郭・寸法線・開口を一様に変えて通常家具を維持する', async ({ page }) => {
  const plan = { ...editablePlan, annotations: { rooms: [{ id: 'room', name: '居間', points: [[2,2],[4,2],[4,4],[2,4]] }],
    dimensions: [{ id: 'dimension', start: [2,2], end: [4,2] }] },
    walls: [{ ...editablePlan.walls[0], openings: [{ id: 'window', kind: 'window', offset: 2, width: 1, bottom: .8, height: 1 }] }] };
  const desk = { id: 'desk', type: 'desk', name: '机', w: 1, d: .5, h: .7, x: 0, z: 0, rot: 0, color: '#123456' };
  await seedEditablePlan(page, [desk], plan); await page.goto('/planner');
  await page.getByRole('button', { name: '図面全体のサイズを補正', exact: true }).click();
  await panel(page).getByRole('combobox', { name: '補正の方法', exact: true }).selectOption('tatami');
  await panel(page).getByRole('combobox', { name: '補正に使う部屋', exact: true }).selectOption('room');
  await panel(page).getByLabel('選択した部屋の帖数', { exact: true }).fill('4');
  await panel(page).getByLabel('1帖の面積 (m²)', { exact: true }).fill('2.25');
  await apply(page);
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.w).toBe(12);
  const next = (await savedPlan(page)).room;
  expect(next.items).toEqual([desk]);
  expect(next.customPlan.annotations.rooms[0].points).toEqual([[3,3],[6,3],[6,6],[3,6]]);
  expect(next.customPlan.annotations.dimensions[0].end).toEqual([6,3]);
  expect(next.customPlan.walls[0].openings[0]).toEqual({ id: 'window', kind: 'window', offset: 3, width: 1.5, bottom: .8, height: 1 });
});

test('不正入力・家具が収まらない補正を拒否し、終了・方式切替で図面を変更しない', async ({ page }) => {
  const desk = { id: 'desk', type: 'desk', name: '机', w: 1, d: .5, h: .7, x: 3, z: 0, rot: 0, color: '#123456' };
  await seedEditablePlan(page, [desk]); await page.goto('/planner');
  await page.getByRole('button', { name: '図面全体のサイズを補正', exact: true }).click();
  await pickEditPoint(page, [2,2]); await pickEditPoint(page, [4,2]);
  await panel(page).getByLabel('実測した長さ (m)', { exact: true }).fill('1');
  const before = await savedPlan(page);
  await apply(page);
  await expect(panel(page).getByRole('alert')).toContainText('家具が新しい床や壁に収まりません');
  expect(await savedPlan(page)).toEqual(before);
  await panel(page).getByLabel('実測した長さ (m)', { exact: true }).fill('9999'); await apply(page);
  await expect(panel(page).getByRole('alert')).toContainText('対応範囲外');
  await panel(page).getByRole('combobox', { name: '補正の方法', exact: true }).selectOption('tatami');
  await expect(page.getByRole('button', { name: '部屋指定点1', exact: true })).toHaveCount(0);
  await panel(page).getByLabel('選択した部屋の帖数', { exact: true }).fill('6'); await apply(page);
  await expect(panel(page).getByRole('alert')).toContainText('輪郭・帖数・換算値');
  await page.getByRole('button', { name: '図面全体のサイズを補正', exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(await savedPlan(page)).toEqual(before);
});


test('サイズ補正を同じボタンで開閉し、入力欄と壁への吸着チェックを領域内へ整える', async ({ page }, testInfo) => {
  await seedEditablePlan(page); await page.goto('/planner');
  const toggle = page.getByRole('button', { name: '図面全体のサイズを補正', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(page)).toHaveAttribute('id', await toggle.getAttribute('aria-controls'));
  await panel(page).getByRole('combobox', { name: '補正の方法', exact: true }).selectOption('tatami');
  for (const control of [panel(page).getByRole('combobox', { name: '補正の方法', exact: true }),
    panel(page).getByRole('combobox', { name: '補正に使う部屋', exact: true }), panel(page).getByLabel('選択した部屋の帖数', { exact: true })]) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toHaveCSS('border-top-width', '1px');
    const box = await control.boundingBox(), container = await panel(page).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(40);
    expect(box.x).toBeGreaterThanOrEqual(container.x);
    expect(box.x + box.width).toBeLessThanOrEqual(container.x + container.width + 1);
  }
  await testInfo.attach('サイズ補正のフォーム', { body: await panel(page).screenshot(), contentType: 'image/png' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel(page)).toHaveCount(0);
  await toggle.click(); await expect(panel(page)).toBeVisible();
  await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  const snap = page.getByRole('checkbox', { name: '輪郭の点を壁に合わせる', exact: true });
  await snap.scrollIntoViewIfNeeded();
  const box = await snap.boundingBox();
  expect(box.width).toBe(16); expect(box.height).toBe(16);
  await snap.uncheck(); await expect(snap).not.toBeChecked();
  await snap.check(); await expect(snap).toBeChecked();
  await expect(snap.locator('..')).toHaveCSS('display', 'flex');
  await testInfo.attach('壁への吸着チェック', { body: await snap.locator('..').screenshot(), contentType: 'image/png' });
});

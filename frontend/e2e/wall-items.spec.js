import { test, expect } from './fixtures/test.js';
import { addCatalogItem, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { seedEditablePlan, savedPlan, pickEditPoint } from './fixtures/plan-edit.js';
import { generateDrawing } from './fixtures/workspace.js';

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

test('扉は壁に付く造作アイテムとして保存され、開閉できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, '扉');
  await expect(page.getByRole('heading', { name: '扉' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  const door = saved.room.items.find(item => item.type === 'door');
  expect(door).toBeTruthy();
  expect(door.wallMount).toBe(true);

  await page.getByLabel('扉の開閉', { exact: true }).check();
  await expect.poll(async () => page.evaluate(() => {
    const room = JSON.parse(localStorage.getItem('syncterior.personal-room')).room;
    return room.items.find(item => item.type === 'door')?.open;
  })).toBe(true);

  // 高さを変えても扉の底は床に接したまま（中心高さ＝高さの半分に揃う）。
  await page.getByLabel('家具の高さ (H)', { exact: true }).fill('1.8');
  await expect.poll(async () => page.evaluate(() => {
    const room = JSON.parse(localStorage.getItem('syncterior.personal-room')).room;
    const door = room.items.find(item => item.type === 'door');
    return door && { h: door.h, mountY: door.mountY };
  })).toEqual({ h: 1.8, mountY: .9 });
});

test('ガラス引き戸は壁に付く造作アイテムとして保存され、開閉できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'ガラス引き戸');
  await expect(page.getByRole('heading', { name: 'ガラス引き戸' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  const door = saved.room.items.find(item => item.type === 'glassdoor');
  expect(door).toBeTruthy();
  expect(door.wallMount).toBe(true);

  await page.getByLabel('ガラス引き戸の開閉', { exact: true }).check();
  await expect.poll(async () => page.evaluate(() => {
    const room = JSON.parse(localStorage.getItem('syncterior.personal-room')).room;
    return room.items.find(item => item.type === 'glassdoor')?.open;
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
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await generateDrawing(page);

  // 開口は図面が正本で、配置モードでは参照アイテムとして平面図・一覧に現れる。
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(page.getByRole('button', { name: '扉を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '窓を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '玄関扉を選択', exact: true })).toBeVisible();

  // 玄関扉（幅1.0m）より大きいソファは搬入できない旨の注意が出る。
  await page.getByRole('button', { name: 'ソファを選択', exact: true }).click();
  await expect(page.getByText('玄関扉（幅1.0m・高さ2.0m）より大きいため、部屋に搬入できない可能性があります。', { exact: true })).toBeVisible();

  // 玄関扉も扉と同じく幅・高さを変更でき、注意文の寸法も追随する。
  await page.getByRole('button', { name: '玄関扉を選択', exact: true }).click();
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
  await page.getByRole('button', { name: '扉を選択', exact: true }).click();
  await page.getByLabel('扉の開閉', { exact: true }).check();
  await page.getByLabel('家具の幅 (W)', { exact: true }).fill('1.8');
  await expect.poll(async () => {
    const door = (await savedPlan(page)).room.customPlan.walls
      .flatMap(wall => wall.openings).find(opening => opening.kind === 'door');
    return door && { width: door.width, open: door.open, offset: door.offset };
  }).toEqual({ width: 1.8, open: true, offset: expect.closeTo(2, 1) });

  await page.getByRole('button', { name: '窓を選択', exact: true }).click();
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
});

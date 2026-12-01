import { test, expect } from './fixtures/test.js';
import { addCatalogItem, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';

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

test('扉付き仕切り壁は本物の開口を持つ壁として保存される', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, '扉付き仕切り壁');
  await expect(page.getByRole('heading', { name: '扉付き仕切り壁' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  const wall = saved.room.customPlan.walls.find(value => value.openings.length > 0);
  expect(wall).toBeTruthy();
  expect(wall.openings[0].kind).toBe('door');
  expect(wall.openings[0].bottom).toBe(0);
});

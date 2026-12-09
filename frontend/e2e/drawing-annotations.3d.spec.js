import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { addCatalogItem } from './fixtures/workspace.js';
import { editablePlan } from './fixtures/plan-edit.js';

for (const [name, width] of [['デスクトップ', 1440], ['モバイル幅', 390]]) {
  test(`${name}で注釈を保持した図面から実3Dを生成し、家具を配置しても図面保存を変更しない`, async ({ page }) => {
    const plan = { ...editablePlan, annotations: {
      rooms: [{ id: 'room-label', name: 'リビング', points: [[1,1],[5,1],[5,4],[1,4]] }],
      dimensions: [{ id: 'dimension', start: [1,1], end: [4,5] }],
    } };
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
    await page.goto('/planner');
    await page.getByRole('button', { name: '図面から3Dを表示', exact: true }).click();
    await waitForSceneToSettle(page);
    await expect(page.locator('.room-name-3d')).toHaveText('リビング');
    await expect(page.locator('.room-name-3d')).toBeVisible();
    await addCatalogItem(page, 'デスク');
    await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
    await waitForSceneToSettle(page);
    await page.getByLabel('左右位置 (X)').fill('-1');
    await page.getByLabel('前後位置 (Z)').fill('0');
    await expect(page.locator('.placed-furniture-room')).toHaveText('リビング');
    await expect(page.getByText('部屋：リビング', {exact:true})).toBeVisible();
    await page.screenshot({path:test.info().outputPath('furniture-room-name.png')});
    await page.getByLabel('左右位置 (X)').fill('2.5');
    await expect(page.locator('.placed-furniture-room')).toHaveCount(0);
    await page.screenshot({path:test.info().outputPath('room-labels-3d.png')});
    const room = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room);
    expect(room.customPlan).toEqual(plan); expect(room.items).toHaveLength(1);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')).plan)).toEqual(plan);
    await page.getByRole('button', { name: '図面モード', exact: true }).click();
    await expect(page.locator('.drawing-annotations').getByText('リビング', { exact: true })).toBeVisible();
    await expect(page.locator('.drawing-annotations').getByText('5.00 m', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '図面を保存', exact: true }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room)).toEqual(room);
  });
}

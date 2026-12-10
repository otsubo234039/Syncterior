import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { addCatalogItem } from './fixtures/workspace.js';
import { editablePlan } from './fixtures/plan-edit.js';

for (const [name, width] of [['デスクトップ', 1440], ['モバイル幅', 390]]) {
  test(`${name}で部屋名未登録の図面でも表示切替を操作できる`, async ({ page }) => {
    const plan = { ...editablePlan, annotations: { rooms: [], dimensions: [] } };
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
    await page.goto('/planner');
    page.on('dialog', dialog => { void dialog.accept(); });
    await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
    await waitForSceneToSettle(page);
    const roomNames = page.getByRole('button', { name: '部屋名表示', exact: true });
    await expect(roomNames).toBeVisible();
    await expect(roomNames).toHaveText('部屋名');
    await expect(roomNames).toHaveAttribute('aria-pressed', 'true');
    await roomNames.click();
    await expect(roomNames).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.room-name-3d')).toHaveCount(0);
  });
}

test('別図面の反映で家具配置が失われる場合は確認し、取消後も図面モードに留まる', async ({ page }) => {
  const plan = { ...editablePlan, annotations: { rooms: [], dimensions: [] } };
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
  await page.goto('/planner');
  const dialogPromise = page.waitForEvent('dialog');
  const clickPromise = page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  const dialog = await dialogPromise;
  expect(dialog.message()).toContain('家具配置');
  await dialog.dismiss();
  await clickPromise;
  await expect(page.getByRole('button', { name: '図面モード', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '壁を追加', exact: true })).toBeVisible();
});

for (const [name, width] of [['デスクトップ', 1440], ['モバイル幅', 390]]) {
  test(`${name}で注釈を保持した図面から実3Dを生成し、家具を配置しても図面保存を変更しない`, async ({ page }) => {
    const plan = { ...editablePlan, annotations: {
      rooms: [{ id: 'room-label', name: 'リビング', points: [[1,1],[5,1],[5,4],[1,4]] }],
      dimensions: [{ id: 'dimension', start: [1,1], end: [4,5] }],
    } };
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
    await page.goto('/planner');
    page.on('dialog', dialog => { void dialog.accept(); });
    await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
    await waitForSceneToSettle(page);
    await expect(page.locator('.room-name-3d')).toHaveText('リビング');
    await expect(page.locator('.room-name-3d')).toBeVisible();
    const roomNames = page.getByRole('button', { name: '部屋名表示', exact: true });
    await expect(roomNames).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '平面図', exact: true }).click();
    const planRoomName = page.locator('.plan-room-name');
    await expect(planRoomName).toHaveText('リビング');
    await expect(page.locator('.room-name-3d')).toHaveCount(0);
    const labelHeight = await planRoomName.evaluate(element => element.getBoundingClientRect().height);
    expect(labelHeight).toBeGreaterThanOrEqual(16);
    const planTypography = await planRoomName.evaluate(element => {
      const style = getComputedStyle(element);
      return [style.fontFamily, style.fontWeight, style.fill];
    });
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await waitForSceneToSettle(page);
    await expect(page.locator('.viewport-scene')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.room-name-3d')).toHaveText('リビング');
    const threeDTypography = await page.locator('.room-name-3d').evaluate(element => {
      const style = getComputedStyle(element);
      return [style.fontFamily, style.fontWeight, style.color];
    });
    expect(threeDTypography).toEqual(planTypography);
    await expect(planRoomName).toHaveCount(0);
    await roomNames.click();
    await expect(roomNames).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.room-name-3d')).toHaveCount(0);
    await page.getByRole('button', { name: '平面図', exact: true }).click();
    await expect(page.locator('.plan-room-name')).toHaveCount(0);
    await roomNames.click();
    await expect(page.locator('.plan-room-name')).toHaveText('リビング');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await waitForSceneToSettle(page);
    await expect(page.locator('.viewport-scene')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.room-name-3d')).toHaveText('リビング');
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
    const drawingTypography = await page.locator('.drawing-annotations .room-name-label').evaluate(element => {
      const style = getComputedStyle(element);
      return [style.fontFamily, style.fontWeight, style.fill];
    });
    expect(drawingTypography).toEqual(planTypography);
    await expect(page.locator('.drawing-annotations').getByText('5.00 m', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '図面を保存', exact: true }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room)).toEqual(room);
  });
}

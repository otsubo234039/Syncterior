import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { addCatalogItem, enterLayout, openLayout, openDrawingTools } from './fixtures/workspace.js';
import { editablePlan } from './fixtures/plan-edit.js';

for (const [name, width] of [['デスクトップ', 1440], ['モバイル幅', 390]]) {
  test(`${name}で凹形の部屋名を実3Dと平面図で輪郭内の余白へ表示する`, async ({ page }, info) => {
    const points = [[.5,.5],[1.5,.5],[1.5,4],[5,4],[5,5],[.5,5]];
    const plan = { ...editablePlan, annotations: { rooms: [{ id: 'corridor', name: '廊下', points }], dimensions: [] } };
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
    await page.goto('/planner');
    await enterLayout(page); await waitForSceneToSettle(page);
    await expect(page.locator('.room-name-3d')).toHaveText('廊下');
    await expect(page.locator('.room-name-3d')).toBeVisible();
    await info.attach('凹形の部屋名の実3D表示', { body: await page.screenshot({ path: info.outputPath('concave-room-3d.png') }), contentType: 'image/png' });
    await page.getByRole('button', { name: '平面図', exact: true }).click();
    const label = page.locator('.plan-room-name');
    await expect(label).toHaveText('廊下');
    const [x, y] = await label.evaluate(node => [Number(node.getAttribute('x')), Number(node.getAttribute('y'))]);
    expect(x + plan.w / 2).toBeGreaterThan(.5); expect(x + plan.w / 2).toBeLessThan(1.5);
    expect(y + plan.d / 2).toBeGreaterThan(4); expect(y + plan.d / 2).toBeLessThan(5);
    await page.getByRole('button', { name: '3D', exact: true }).click(); await waitForSceneToSettle(page);
    await expect(page.locator('.room-name-3d')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).toBeNull();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')).plan);
    expect(saved.annotations.rooms[0].points).toEqual(points);
  });

  test(`${name}で部屋名未登録の図面でも表示切替を操作できる`, async ({ page }) => {
    const plan = { ...editablePlan, annotations: { rooms: [], dimensions: [] } };
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
    await page.goto('/planner');
    await enterLayout(page);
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

test('別図面の読み込み時に家具配置の確認を取り消すと元の図面モードに留まる', async ({ page }) => {
  await openLayout(page); await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await openDrawingTools(page);
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({ name: 'new.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, plan: editablePlan })) });
  const dialog = page.locator('.change-confirmation');
  await expect(dialog).toContainText('現在の家具配置はリセット');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('button', { name: '図面モード', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('ワンルーム');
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
    await enterLayout(page);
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

import { addCatalogItem, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { PerspectiveCamera, Vector3 } from 'three';
import { test, expect, waitForSceneToSettle } from './fixtures/test.js';

test.use({ sceneMode: 'full' });

test('実際の3Dキャンバス上で家具をドラッグできる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await page.getByLabel('左右位置 (X)').fill('0.5');
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => canvas.evaluate(element => Boolean(element.getContext('webgl2')))).toBe(true);
  await waitForSceneToSettle(page);
  const bounds = await canvas.boundingBox();
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 1000);
  camera.position.set(8, 7, 9);
  camera.lookAt(0, .5, 0);
  camera.updateMatrixWorld();
  const point = new Vector3(.5, .74, 0).project(camera);
  const x = bounds.x + (point.x + 1) * bounds.width / 2;
  const y = bounds.y + (1 - point.y) * bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 55, y - 15, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByLabel('左右位置 (X)')).not.toHaveValue('0.5');
  const value = Number(await page.getByLabel('左右位置 (X)').inputValue());
  expect(Number.isFinite(value)).toBe(true);
  expect(Math.abs(value)).toBeLessThanOrEqual(2.1);
});

test('回転した家具を壁際へドラッグしても外形が部屋に収まり、そのまま内側へ戻せる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await page.getByRole('button', { name: '90° 回転' }).click();
  const xInput = page.getByLabel('左右位置 (X)');
  const zInput = page.getByLabel('前後位置 (Z)');
  await xInput.fill('0.5');
  await zInput.fill('0.5');
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await waitForSceneToSettle(page);
  const bounds = await canvas.boundingBox();
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 1000);
  camera.position.set(8, 7, 9);
  camera.lookAt(0, .5, 0);
  camera.updateMatrixWorld();
  const screen = (x, z) => {
    const point = new Vector3(x, .74, z).project(camera);
    return [bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2];
  };
  await page.mouse.move(...screen(.5, .5));
  await page.mouse.down();
  try {
    await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
    await page.mouse.move(...screen(3, 2), { steps: 12 });
    await expect(xInput).toHaveValue('2.4');
    await expect(zInput).toHaveValue('1.5');
    await page.mouse.move(...screen(1, 1), { steps: 12 });
    await expect(xInput).toHaveValue('1.0');
    await expect(zInput).toHaveValue('1.0');
  } finally {
    await page.mouse.up();
  }
  await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
});


test('実3Dのドラッグで他の家具との重なりを防ぎ、空いた場所へ続けて移動できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'デスク');
  await addCatalogItem(page, 'ダイニングチェア');
  await page.getByLabel('前後位置 (Z)').fill('0');
  await page.getByLabel('左右位置 (X)').fill('1.2');
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await waitForSceneToSettle(page);
  const bounds = await canvas.boundingBox();
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 1000);
  camera.position.set(8, 7, 9); camera.lookAt(0, .5, 0); camera.updateMatrixWorld();
  const screen = (x, z) => {
    const point = new Vector3(x, .74, z).project(camera);
    return [bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2];
  };
  await page.mouse.move(...screen(0, 0));
  await page.mouse.down();
  try {
    await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
    await page.mouse.move(...screen(1.2, 0), { steps: 12 });
    await expect(page.getByRole('alert')).toContainText('家具が重なるため移動できません');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room'))
      .room.items.find(item => item.type === 'desk').x)).toBeLessThanOrEqual(.36 + 1e-8);
    await page.mouse.move(...screen(0, 1), { steps: 12 });
    // 投影座標の丸めで微小な負数になっても、数値として同じ位置なら許容する。
    await expect.poll(async () => Number(await page.getByLabel('左右位置 (X)').inputValue())).toBeCloseTo(0, 1);
    await expect(page.getByLabel('前後位置 (Z)')).toHaveValue('1.0');
    await expect(page.getByRole('alert')).toHaveCount(0);
  } finally {
    await page.mouse.up();
  }
});

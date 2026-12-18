import { PerspectiveCamera, Vector3 } from 'three';
import { catalog } from '../src/features/room-planner/data/catalog.js';
import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { openLayout } from './fixtures/workspace.js';

const sofaPosition = page => page.evaluate(() => {
  const item = JSON.parse(localStorage.getItem('syncterior.personal-room')).room.items
    .find(furniture => furniture.type === 'sofa');
  return { x: item.x, z: item.z };
});

test('実WebGLで家具のドラッグ移動を一操作として元に戻してやり直す', async ({ page }) => {
  const sofa = { ...catalog[0], id: 'history-sofa', x: -.7, z: -.5, rot: 0 };
  await page.addInitScript(item => localStorage.setItem('syncterior.personal-room', JSON.stringify({
    version: 1, room: { planKey: 'studio', items: [item] },
  })), sofa);
  await openLayout(page, '/planner');
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await waitForSceneToSettle(page);
  const bounds = await canvas.boundingBox();
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 1000);
  camera.position.set(8, 7, 9);
  camera.lookAt(0, .5, 0);
  camera.updateMatrixWorld();
  const screen = (x, z) => {
    const point = new Vector3(x, .5, z).project(camera);
    return [bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2];
  };
  const initial = await sofaPosition(page);
  await page.mouse.move(...screen(initial.x, initial.z));
  await page.mouse.down();
  try {
    await expect(page.getByRole('heading', { name: '2人掛けソファ', exact: true })).toBeVisible();
    await page.mouse.move(...screen(-.9, -.9), { steps: 8 });
  } finally {
    await page.mouse.up();
  }
  const moved = await sofaPosition(page);
  expect(moved).not.toEqual(initial);

  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(() => sofaPosition(page)).toEqual(initial);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect.poll(() => sofaPosition(page)).toEqual(moved);
});

test('スマホ版の3D表示で家具をドラッグ移動し、元に戻してやり直す', async ({ page }) => {
  const sofa = { ...catalog[0], id: 'mobile-history-sofa', x: -.7, z: -.5, rot: 0 };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(item => localStorage.setItem('syncterior.personal-room', JSON.stringify({
    version: 1, room: { planKey: 'studio', items: [item] },
  })), sofa);
  await openLayout(page, '/mobile?layout=mobile');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await waitForSceneToSettle(page);
  await expect(page.locator('.sidebar.catalog-only')).toBeVisible();

  const bounds = await canvas.boundingBox();
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 1000);
  camera.position.set(8, 7, 9);
  camera.lookAt(0, .5, 0);
  camera.updateMatrixWorld();
  const screen = (x, z) => {
    const point = new Vector3(x, .5, z).project(camera);
    return [bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2];
  };
  const initial = await sofaPosition(page);
  await page.mouse.move(...screen(initial.x, initial.z));
  await page.mouse.down();
  try {
    await expect(page.locator('.mobile-furniture-properties h3')).toHaveText('2人掛けソファ');
    await page.mouse.move(...screen(-.9, -.9), { steps: 8 });
  } finally {
    await page.mouse.up();
  }
  const moved = await sofaPosition(page);
  expect(moved).not.toEqual(initial);

  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(() => sofaPosition(page)).toEqual(initial);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect.poll(() => sofaPosition(page)).toEqual(moved);
});

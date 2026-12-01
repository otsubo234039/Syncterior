import { PerspectiveCamera, Vector3 } from 'three';
import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { openLayout, startWithEmptyRoom } from './fixtures/workspace.js';

test('名前付き保存から読み込んだ家具を実WebGLへ反映し、選択できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await page.getByRole('button', { name: /^デスク/ }).click();
  await page.getByLabel('家具の色').fill('#123456');
  await page.getByRole('button', { name: '名前を付けて配置を保存', exact: true }).click();
  await page.getByLabel('配置の名前', { exact: true }).fill('3Dの配置');
  await page.getByRole('button', { name: 'この名前で保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '選択を削除' }).click();
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  await page.getByRole('radio', { name: /3Dの配置/ }).check();
  await page.getByRole('button', { name: '選択した配置を読み込む' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await waitForSceneToSettle(page);
  const bounds = await canvas.boundingBox();
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 1000);
  camera.position.set(8, 7, 9); camera.lookAt(0, .5, 0); camera.updateMatrixWorld();
  const point = new Vector3(0, .74, 0).project(camera);
  await page.mouse.click(bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2);
  await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
  await expect(page.getByLabel('家具の色')).toHaveValue('#123456');
});

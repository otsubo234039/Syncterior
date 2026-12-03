import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { openLayout } from './fixtures/workspace.js';

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`実WebGLを全画面に拡大して終了後も描画と寸法操作を維持する（幅${viewport.width}）`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await openLayout(page);
    await waitForSceneToSettle(page);
    const preview = page.getByRole('region', { name: '部屋の3Dプレビュー' });
    const before = await preview.boundingBox();
    await page.screenshot({ path: testInfo.outputPath('layout.png') });
    await page.getByRole('button', { name: '全画面表示', exact: true }).click();
    await expect.poll(() => preview.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
    await waitForSceneToSettle(page);
    const canvas = preview.locator('canvas');
    await expect.poll(() => canvas.evaluate(node => node.width / node.height)).toBeCloseTo(viewport.width / viewport.height, 1);
    await page.getByRole('button', { name: '寸法表示', exact: true }).click();
    await expect(page.getByRole('button', { name: '寸法表示', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: '全画面を終了', exact: true }).click();
    await expect.poll(() => preview.boundingBox()).toEqual(before);
    await waitForSceneToSettle(page);
    await page.getByRole('button', { name: '寸法表示', exact: true }).click();
    await expect(page.getByRole('button', { name: '寸法表示', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
}

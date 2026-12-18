import { fileURLToPath } from 'node:url';
import { test, expect, drawCalls, waitForSceneToSettle } from './fixtures/test.js';
import { openImageImport, convertAndPreview, reloadLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { calibrateDrawing } from './fixtures/floor-plan.js';
import { analyzeSelectedImage, dragImageCrop } from './fixtures/image-crop.js';

for (const [name,width] of [['デスクトップ幅',1440],['モバイル幅',390]]) {
  test(`${name}で選択範囲だけを解析し、下絵・実寸補正・実WebGL・保存復元の座標を一致させる`, async ({ page },testInfo) => {
    await page.setViewportSize({ width,height: 950 }); await startWithEmptyRoom(page);
    await page.goto('/planner'); await openImageImport(page);
    await page.getByRole('combobox', { name: '解析範囲', exact: true }).selectOption('area');
    await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/colored.jpg',import.meta.url)));
    await dragImageCrop(page,[.1,.1],[.9,.9]); await analyzeSelectedImage(page);
    const preview = await page.locator('.floor-drawing image').getAttribute('href');
    const size = await page.evaluate(async url => { const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      const size = [bitmap.width,bitmap.height]; bitmap.close(); return size; },preview);
    expect(size[0]).toBeLessThan(554); expect(size[1]).toBeLessThan(554);
    const before = await calibrateDrawing(page);
    await convertAndPreview(page); await waitForSceneToSettle(page);
    expect(await drawCalls(page)).toBeGreaterThan(0);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
    expect(saved.room.customPlan.w).toBeCloseTo(before.w*1.2,6);
    expect(saved.room.customPlan.w/saved.room.customPlan.d).toBeCloseTo(size[0]/size[1],8);
    for (const field of ['crop','backgroundMask','sourceWidth','sourceHeight','preview','pixels']) expect(saved.room.customPlan).not.toHaveProperty(field);
    await page.getByRole('region', { name: '部屋の3Dプレビュー' }).screenshot({ path: testInfo.outputPath('範囲解析の実3D.png') });
    await reloadLayout(page); await waitForSceneToSettle(page);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.customPlan)).toEqual(saved.room.customPlan);
  });
}

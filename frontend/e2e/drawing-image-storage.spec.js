import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures/test.js';
import { editDrawing, importDrawingImage, editablePlan, savedPlan } from './fixtures/plan-edit.js';
import { openDrawingTools, finishDrawingReplacement, reloadPlanner } from './fixtures/workspace.js';

const imageNode = page => editDrawing(page).locator('image');
const storedDrawing = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')));
const upload = (page, document) => page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({
  name: 'drawing.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document)),
});

test('画像変換の自動保存だけで下絵を復元し、図面保存とJSONの往復でも同じ画像を維持する', async ({ page }, testInfo) => {
  await page.goto('/planner'); await importDrawingImage(page);
  const preview = await imageNode(page).getAttribute('href');
  expect((await savedPlan(page)).image.preview).toBe(preview);
  expect(await storedDrawing(page)).toBeNull();
  await reloadPlanner(page);
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  await expect(page.getByLabel('下絵を表示', { exact: true })).toBeChecked();
  await testInfo.attach('再読み込み後の下絵', { body: await editDrawing(page).screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const document = await storedDrawing(page);
  expect(document.image.preview).toBe(preview);
  expect(document.image).not.toHaveProperty('pixels');
  await openDrawingTools(page);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '図面を書き出す', exact: true }).click();
  const download = await downloadEvent;
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported).toEqual(document);
  await upload(page, { version: 1, plan: editablePlan, drawingId: 'without-image' });
  await finishDrawingReplacement(page);
  await expect(imageNode(page)).toHaveCount(0);
  await openDrawingTools(page); await upload(page, exported); await finishDrawingReplacement(page);
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  await reloadPlanner(page);
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  // 自動保存を消した場合も、明示保存した図面の下絵へ戻れる。
  await page.evaluate(() => localStorage.removeItem('syncterior.personal-room'));
  await reloadPlanner(page);
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  expect(await storedDrawing(page)).toEqual(document);
});

test('不正な下絵付きJSONを拒否し、保存領域が使えなくても画面の下絵と編集を維持する', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (['syncterior.personal-room', 'syncterior.drawing'].includes(key) && !window.__allowImageStorage) throw new DOMException('容量不足', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.goto('/planner'); await importDrawingImage(page);
  const preview = await imageNode(page).getAttribute('href');
  await expect(page.locator('.drawing-notice').getByRole('alert')).toContainText('個人配置を保存できませんでした');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await expect(page.locator('.drawing-notice').getByRole('alert')).toContainText('図面を保存できませんでした');
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  await openDrawingTools(page);
  await upload(page, { version: 1, plan: editablePlan, image: { preview: 'https://example.com/image.png', width: 10, height: 10 } });
  await expect(page.locator('.drawing-notice').getByRole('alert')).toContainText('不正な図面');
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  const truncated = preview.slice(0, 'data:image/png;base64,'.length + 32);
  await upload(page, { version: 1, plan: editablePlan, image: { preview: truncated, width: 200, height: 150 } });
  await expect(page.locator('.drawing-notice').getByRole('alert')).toContainText('保存した下絵を読み込めません');
  await expect(imageNode(page)).toHaveAttribute('href', preview);
  // 保存を再試行し、画面内の下絵を明示保存できる。
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.evaluate(() => { window.__allowImageStorage = true; });
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  expect((await storedDrawing(page)).image.preview).toBe(preview);
});

test('再読み込み後に遅れて復元した下絵を別の図面へ適用せずbitmapを解放する', async ({ page }) => {
  await page.addInitScript(plan => {
    if (!localStorage.getItem('syncterior.drawing')) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 64, 64);
      localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan, drawingId: 'old-image',
        image: { preview: canvas.toDataURL('image/png'), width: 64, height: 64 } }));
    }
    const bitmap = window.createImageBitmap.bind(window);
    window.__underlayClosed = 0;
    window.createImageBitmap = async (...args) => {
      await new Promise(resolve => { window.__releaseUnderlay = resolve; });
      const result = await bitmap(...args), close = result.close.bind(result);
      result.close = () => { window.__underlayClosed++; close(); };
      return result;
    };
  }, editablePlan);
  await page.goto('/planner');
  await expect.poll(() => page.evaluate(() => typeof window.__releaseUnderlay)).toBe('function');
  await openDrawingTools(page);
  await upload(page, { version: 1, plan: { ...editablePlan, name: '新しい図面' }, drawingId: 'next' });
  await finishDrawingReplacement(page);
  await expect(imageNode(page)).toHaveCount(0);
  await page.evaluate(() => window.__releaseUnderlay());
  await expect.poll(() => page.evaluate(() => window.__underlayClosed)).toBeGreaterThan(0);
  await expect(imageNode(page)).toHaveCount(0);
  expect((await savedPlan(page)).room.customPlan.name).toBe('新しい図面');
  expect((await savedPlan(page)).image).toBeUndefined();
});

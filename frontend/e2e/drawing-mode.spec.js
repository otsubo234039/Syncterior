import { acceptChange, generateDrawing, openDrawingTools, startWithEmptyRoom } from './fixtures/workspace.js';
import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures/test.js';
import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { seedEditablePlan, editablePlan, pickEditPoint } from './fixtures/plan-edit.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => { if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })); }, newDrawing());
});

const stored = page => page.evaluate(() => ({ drawing: JSON.parse(localStorage.getItem('syncterior.drawing')), room: localStorage.getItem('syncterior.personal-room') }));

test('図面から3Dへの反映を元に戻しても図面と配置の識別を混同しない', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '図面履歴と配置履歴の検証はPC版に限定する');
  await startWithEmptyRoom(page); await page.goto('/planner');
  await openDrawingTools(page);
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, plan: editablePlan })) });
  await generateDrawing(page);
  await expect(page.getByRole('heading', { name: editablePlan.name, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: '部屋の3Dプレビュー' })).toBeVisible();
  const sidebar = page.locator('.sidebar');
  await expect(sidebar.getByText('個人編集でのみ適用', { exact: true })).toHaveCount(0);
  await expect(sidebar.getByText('選択すると壁に収まる位置に配置', { exact: true })).toHaveCount(0);
  await expect(sidebar.getByText('家具は床と壁に収まる位置へ追加します。図面から作成した間取りは個人保存のみ対応しています。', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '配置中の家具' }).getByText(/^\d+点$/)).toHaveCount(0);
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.room.customPlan).toEqual(editablePlan);
  expect(saved.drawingId).toBeDefined();

  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ワンルーム', exact: true })).toBeVisible();
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.room.customPlan).toBeUndefined();
  expect(saved.drawingId).toBeUndefined();

  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(page.getByRole('heading', { name: editablePlan.name, exact: true })).toBeVisible();
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.room.customPlan).toEqual(editablePlan);
  expect(saved.drawingId).toBeDefined();
});

test('初期表示の図面を3Dなしで作図・保存し、再読込して同じ壁と高さを復元できる', async ({ page }) => {
  await page.goto('/planner');
  await expect(page.getByRole('button', { name: '図面モード', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeEnabled();
  await page.locator('.drawing-metadata-panel > summary').click();
  await page.locator('.drawing-metadata-panel').getByLabel('図面名', { exact: true }).fill('保存する図面');
  await page.locator('.drawing-metadata-panel').getByLabel('壁の高さ (m)', { exact: true }).fill('3');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '保存済み' })).toBeVisible();
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  const before = await stored(page);
  expect(JSON.parse(before.room).room.customPlan).toEqual(before.drawing.plan); expect(before.drawing.plan.walls).toHaveLength(1);
  expect(before.drawing.plan.h).toBe(3); expect(before.drawing.plan.name).toBe('保存する図面');
  await page.screenshot({ path: test.info().outputPath('drawing-mode.png'), fullPage: true });
  await page.reload();
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  await page.locator('.drawing-metadata-panel > summary').click();
  await expect(page.locator('.drawing-metadata-panel').getByLabel('図面名', { exact: true })).toHaveValue('保存する図面');
  expect(await stored(page)).toEqual(before);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('図面ファイルを往復し、破損ファイルを拒否して現在の図面と保存を維持する', async ({ page }) => {
  await page.goto('/planner');
  const file = page.getByLabel('図面ファイルを開く', { exact: true });
  await file.setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, plan: editablePlan })) });
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const before = await stored(page);
  const download = page.waitForEvent('download');
  await openDrawingTools(page);
  await page.getByRole('button', { name: '図面を書き出す', exact: true }).click();
  const artifact = await download;
  expect(JSON.parse(await readFile(await artifact.path(), 'utf8'))).toEqual(before.drawing);
  await file.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('broken') });
  await expect(page.getByRole('alert')).toContainText('正しいJSON');
  expect(await stored(page)).toEqual(before);
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
});

test('未保存の図面はモード切替で維持し、別図面の読み込みでは確認後に編集と履歴を置き換える', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  const before = await stored(page);
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  const dialogs = []; page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  await openDrawingTools(page);
  await page.getByRole('button', { name: '保存した図面を開く', exact: true }).click();
  await acceptChange(page, '図面を置き換える');
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  expect((await stored(page)).drawing).toEqual(before.drawing);
  expect(JSON.parse((await stored(page)).room).room.customPlan.walls).toHaveLength(0);
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  await openDrawingTools(page);
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({
    name: 'next.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, plan: { ...editablePlan, name: '新しく読み込む図面', walls: [] } }))
  });
  await acceptChange(page, '図面を置き換える');
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(0);
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('新しく読み込む図面');
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  expect(dialogs).toEqual([]); expect((await stored(page)).drawing).toEqual(before.drawing);
  expect(JSON.parse((await stored(page)).room).room.customPlan.name).toBe('新しく読み込む図面');
});

test('図面の保存失敗を案内し、編集とファイル書き出しを続けて再保存できる', async ({ page }) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    window.__denyDrawingSave = true;
    Storage.prototype.setItem = function (key, value) {
      if (window.__denyDrawingSave && key === 'syncterior.drawing') throw new DOMException('Quota', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('図面を保存できません');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  const download = page.waitForEvent('download');
  await openDrawingTools(page);
  await page.getByRole('button', { name: '図面を書き出す', exact: true }).click();
  await download;
  await page.evaluate(() => { window.__denyDrawingSave = false; });
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await stored(page)).drawing.plan.walls).toHaveLength(1);
});

test('既存の個人配置から図面を開き、編集と明示保存の形状を揃える', async ({ page }) => {
  await seedEditablePlan(page); await page.goto('/planner');
  const before = await stored(page);
  await page.getByRole('button', { name: '壁1を選択', exact: true }).focus(); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '壁の終点', exact: true }).focus(); await page.keyboard.press('Shift+ArrowDown');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const after = await stored(page);
  expect(JSON.parse(after.room).room.customPlan).toEqual(after.drawing.plan); expect(after.drawing.plan.walls[0].end).toEqual([7, 1.1]);
  await page.reload();
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  expect(await stored(page)).toEqual(after);
});

test('画像を使わず寸法を指定して新しい図面を作成できる', async ({ page }) => {
  await page.goto('/planner');
  await openDrawingTools(page);
  await page.locator('.drawing-new > summary').click();
  await page.locator('.drawing-new').getByLabel('図面名', { exact: true }).fill('手描きの図面');
  await page.getByLabel('図面の幅 (m)', { exact: true }).fill('10');
  await page.getByLabel('図面の奥行き (m)', { exact: true }).fill('5');
  await page.getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const value = (await stored(page)).drawing.plan;
  expect([value.name, value.w, value.d]).toEqual(['手描きの図面', 10, 5]);
  expect(value.walls).toHaveLength(0);
});

test('端点のドラッグ中に図面を読み込んでも古い編集の後始末で図面を上書きしない', async ({ page }) => {
  await seedEditablePlan(page); await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await page.getByRole('button', { name: '壁1を選択', exact: true }).click();
  const endpoint = page.getByRole('button', { name: '壁の終点', exact: true });
  await endpoint.scrollIntoViewIfNeeded();
  const box = await endpoint.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 30, { steps: 3 });
  await expect(endpoint).not.toHaveAttribute('transform', 'translate(7 1)');
  const plan = { ...editablePlan, name: '差し替えた図面', walls: [] };
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({ name: 'next.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, plan })) });
  await page.mouse.up();
  await acceptChange(page, '図面を置き換える');
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  expect((await stored(page)).drawing.plan).toEqual(plan);
});

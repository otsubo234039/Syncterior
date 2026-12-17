import { test, expect } from './fixtures/test.js';
import { addCatalogItem, openLayout, openDrawingTools, startWithEmptyRoom } from './fixtures/workspace.js';
import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { editablePlan, pickEditPoint } from './fixtures/plan-edit.js';

const stored = page => page.evaluate(() => ({ room: localStorage.getItem('syncterior.personal-room'), drawing: localStorage.getItem('syncterior.drawing') }));
const confirmation = page => page.locator('.change-confirmation');

test('同じ間取りでは家具を初期化せず、別の間取りはキャンセルとEscで保持し承認時だけ初期化する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'デスク');
  await page.getByLabel('家具の色').fill('#123456');
  const before = await stored(page);
  const plan = page.getByRole('combobox', { name: '間取り', exact: true });
  await plan.selectOption('studio');
  await expect(confirmation(page)).toHaveCount(0);
  expect(await stored(page)).toEqual(before);
  for (const cancel of ['button', 'escape']) {
    await plan.selectOption('family');
    await expect(confirmation(page)).toContainText('現在の家具の位置・色・サイズは引き継がれません');
    await expect(confirmation(page).getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused();
    expect(await stored(page)).toEqual(before);
    if (cancel === 'escape') await page.keyboard.press('Escape');
    else await confirmation(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
    await expect(confirmation(page)).toHaveCount(0);
    await expect(plan).toHaveValue('studio');
    expect(await stored(page)).toEqual(before);
  }
  await plan.selectOption('family');
  await confirmation(page).getByRole('button', { name: '初期化して変更', exact: true }).click();
  await expect(plan).toHaveValue('family');
  const after = await stored(page);
  expect(JSON.parse(after.room).room.planKey).toBe('family');
  expect(JSON.parse(after.room).room.items.some(item => item.color === '#123456')).toBe(false);
});

test('未保存の図面の置換を取り消すと形状と履歴を保ち、承認時だけ新しい図面にする', async ({ page }) => {
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), newDrawing());
  await page.goto('/planner');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  const before = await stored(page);
  const file = page.getByLabel('図面ファイルを開く', { exact: true });
  const data = { name: 'next.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, plan: { ...editablePlan, name: '別の図面' } })) };
  await openDrawingTools(page);
  await file.setInputFiles(data);
  await expect(confirmation(page)).toContainText('未保存の図面・下絵・編集履歴が失われます');
  await confirmation(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeEnabled();
  expect(await stored(page)).toEqual(before);
  await file.setInputFiles(data);
  await confirmation(page).getByRole('button', { name: '図面を置き換える', exact: true }).click();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('別の図面');
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  expect(JSON.parse((await stored(page)).room).room.customPlan.name).toBe('別の図面');
});

test('図面の読込時に家具を失うことを確認し、3Dへの表示切替では再確認しない', async ({ page }) => {
  await openLayout(page);
  const before = await stored(page);
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await openDrawingTools(page);
  const file = page.getByLabel('図面ファイルを開く', { exact: true });
  const data = { name: 'next.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, plan: editablePlan })) };
  await file.setInputFiles(data);
  await expect(confirmation(page)).toContainText('現在の家具配置はリセット');
  await page.keyboard.press('Escape'); expect(await stored(page)).toEqual(before);
  await file.setInputFiles(data);
  await confirmation(page).getByRole('button', { name: '図面を置き換える', exact: true }).click();
  expect(JSON.parse((await stored(page)).room).room.items).toEqual([]);
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await expect(confirmation(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: editablePlan.name, exact: true })).toBeVisible();
});

test('未保存の図面からページ移動を取り消せて、再読み込みにはブラウザ標準の確認を要求する', async ({ page }) => {
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), newDrawing());
  await page.goto('/planner');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  await page.getByRole('link', { name: 'ランディングページへ移動' }).click();
  await expect(confirmation(page)).toContainText('保存・送信できていない変更が失われます');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/planner/);
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  const dialog = page.waitForEvent('dialog');
  await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
  const warning = await dialog;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
});

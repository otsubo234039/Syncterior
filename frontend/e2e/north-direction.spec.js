import { test, expect } from './fixtures/test.js';
import { editablePlan } from './fixtures/plan-edit.js';
import { enterDrawing, enterLayout, openDrawingTools, reloadPlanner } from './fixtures/workspace.js';
import { readFile } from 'node:fs/promises';

const editor = page => page.getByRole('region', { name: '図面の編集', exact: true });
const savedNorth = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room'))?.room.customPlan.north ?? null);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => {
    if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan }));
  }, editablePlan);
});

test('図面のコンパスを開閉して北を記録し、履歴・保存・平面図・JSONで維持する', async ({ page }) => {
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`);
  await enterDrawing(page);
  const toggle = page.getByRole('button', { name: '方位を設定', exact: true });
  if (test.info().project.name === 'desktop') {
    const toolbar = editor(page).getByRole('group', { name: '図面の編集方法', exact: true });
    await expect(toolbar.locator('.drawing-surface-panel')).toHaveCount(0);
    await expect(toolbar.getByRole('button', { name: '図面全体のサイズを補正', exact: true })).toHaveCount(0);
    await expect(page.getByRole('group', { name: '図面の表示倍率', exact: true }).getByRole('button', { name: '方位を設定', exact: true })).toBeVisible();
  }
  await expect(page.getByRole('img', { name: '記録した北の方向' })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  if (test.info().project.name === 'mobile') {
    const popover = page.getByRole('region', { name: '北の方向の設定', exact: true });
    const bounds = await popover.boundingBox();
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    expect(bounds.x + bounds.width / 2).toBeCloseTo(viewport.width / 2, 0);
    expect(viewport.height - bounds.y - bounds.height).toBeLessThanOrEqual(24);
  }
  const dial = page.getByRole('slider', { name: '北の方向', exact: true });
  await expect(dial).toHaveAttribute('aria-valuetext', '未設定');
  await dial.press('Shift+ArrowRight');
  await expect.poll(() => savedNorth(page)).toBe(15);
  await toggle.click(); await expect(dial).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await editor(page).getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(() => savedNorth(page)).toBeNull();
  await editor(page).getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect.poll(() => savedNorth(page)).toBe(15);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await openDrawingTools(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: '図面を書き出す', exact: true }).click();
  const data = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  expect(data.plan.north).toBe(15);
  await enterLayout(page);
  await expect(toggle).toHaveCount(0);
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(page.locator('.north-view-indicator > g')).toHaveAttribute('transform', 'rotate(15 50 50)');
  await reloadPlanner(page); await enterDrawing(page);
  await expect(page.locator('.drawing-stage > .north-view-indicator > g')).toHaveAttribute('transform', 'rotate(15 50 50)');
  await toggle.click(); await page.getByRole('button', { name: '方位の記録を消す', exact: true }).click();
  await expect.poll(() => savedNorth(page)).toBeNull();
  await expect(dial).toHaveAttribute('aria-valuetext', '未設定');
});

test('コンパスのドラッグは終了時だけ記録し取消や画面外への解放で途中の値を保存しない', async ({ page }) => {
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`);
  await enterDrawing(page);
  const toggle = page.getByRole('button', { name: '方位を設定', exact: true });
  await toggle.click();
  const dial = page.getByRole('slider', { name: '北の方向', exact: true });
  const box = await dial.boundingBox();
  await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2); await page.mouse.down();
  await expect(dial).toHaveAttribute('aria-valuenow', '90');
  expect(await savedNorth(page)).toBeNull();
  await page.mouse.up(); await expect.poll(() => savedNorth(page)).toBe(90);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 10); await page.mouse.down();
  await expect(dial).toHaveAttribute('aria-valuenow', '180');
  await dial.dispatchEvent('pointercancel'); await page.mouse.up();
  await expect(dial).toHaveAttribute('aria-valuenow', '90');
  expect(await savedNorth(page)).toBe(90);
  await page.mouse.move(box.x + box.width / 2, box.y + 10); await page.mouse.down();
  await page.keyboard.press('Escape'); await page.mouse.up();
  await expect(dial).toHaveCount(0); expect(await savedNorth(page)).toBe(90);
  await toggle.click(); await dial.press('ArrowRight');
  await expect.poll(() => savedNorth(page)).toBe(91);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

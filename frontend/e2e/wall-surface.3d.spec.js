import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { openLayout, reloadLayout } from './fixtures/workspace.js';
import { reportedWallSurfacePlan } from '../src/features/room-planner/utils/__tests__/helpers/wall-surface-plan.js';

for (const [name, width] of [['デスクトップ', 1440], ['モバイル幅', 390]]) {
  test(`${name}で部屋の壁紙変更を実3Dへ反映し全体設定を維持して保存・復元する`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(plan => {
      if (!localStorage.getItem('syncterior.personal-room')) localStorage.setItem('syncterior.personal-room', JSON.stringify({
        version: 2, room: { planKey: 'custom', customPlan: plan, items: [] },
        surfaces: { floor: 'natural', wall: 'white', wallMode: 'solid' },
      }));
    }, reportedWallSurfacePlan);
    await openLayout(page);
    await waitForSceneToSettle(page);
    const canvas = page.locator('canvas'), before = await canvas.screenshot();
    const controls = page.getByRole('group', { name: '床・壁のテクスチャ', exact: true });
    await controls.getByRole('combobox', { name: '適用先', exact: true }).selectOption('target-room');
    await controls.getByRole('combobox', { name: '壁', exact: true }).selectOption('darkWood');
    await expect.poll(async () => await page.locator('.viewport-scene').getAttribute('aria-busy') !== 'false'
      || before.equals(await canvas.screenshot())).toBe(false);
    await waitForSceneToSettle(page);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
    expect(saved.surfaces).toEqual({ floor: 'natural', wall: 'white', wallMode: 'solid', rooms: { 'target-room': { wall: 'darkWood' } } });
    expect(saved.room.customPlan).toEqual(reportedWallSurfacePlan);
    await info.attach('別の壁を挟んだ部屋の壁紙', { body: await canvas.screenshot(), contentType: 'image/png' });
    await reloadLayout(page); await waitForSceneToSettle(page);
    await controls.getByRole('combobox', { name: '適用先', exact: true }).selectOption('target-room');
    await expect(controls.getByRole('combobox', { name: '壁', exact: true })).toHaveValue('darkWood');
    await controls.getByRole('combobox', { name: '適用先', exact: true }).selectOption('');
    await expect(controls.getByRole('combobox', { name: '壁', exact: true })).toHaveValue('white');
  });
}

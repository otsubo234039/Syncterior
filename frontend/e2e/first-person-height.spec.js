import { test, expect } from './fixtures/test.js';
import { enterLayout, reloadPlanner } from './fixtures/workspace.js';

const height = page => page.getByRole('slider', { name: '目の高さ', exact: true });

test('一人称だけで目の高さを調整し、表示切替では維持し再読込では初期値に戻す', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('syncterior.personal-room')) localStorage.setItem('syncterior.personal-room',JSON.stringify({version:1,room:{planKey:'studio',items:[]}}));
  });
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`);
  await enterLayout(page);
  const saved = await page.evaluate(() => localStorage.getItem('syncterior.personal-room'));
  await expect(height(page)).toHaveCount(0);
  await page.getByRole('button',{name:'一人称',exact:true}).click();
  if (test.info().project.name === 'mobile') {
    await expect(height(page)).toHaveCount(0);
    const fullscreen = page.getByRole('button', { name: '全画面表示', exact: true });
    const toggle = page.getByRole('button', { name: '目線調整を開く', exact: true });
    const fullscreenBounds = await fullscreen.boundingBox(), toggleBounds = await toggle.boundingBox();
    expect(toggleBounds.y).toBeGreaterThan(fullscreenBounds.y);
    await toggle.click();
    await expect(page.getByRole('button', { name: '目線調整を閉じる', exact: true })).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(height(page)).toBeEnabled();
  await expect(height(page)).toHaveValue('1.6');
  await height(page).press('Home'); await expect(height(page)).toHaveValue('0.2');
  await height(page).press('End'); await expect(height(page)).toHaveValue('2.2');
  await height(page).press('ArrowLeft'); await expect(height(page)).toHaveValue('2.19');
  await page.getByRole('button',{name:'平面図',exact:true}).click();
  await expect(height(page)).toHaveCount(0);
  await page.getByRole('button',{name:'一人称',exact:true}).click();
  if (test.info().project.name === 'mobile') {
    await page.getByRole('button', { name: '目線調整を開く', exact: true }).click();
  }
  await expect(height(page)).toHaveValue('2.19');
  await page.getByRole('button',{name:'目の高さを戻す',exact:true}).click();
  await expect(height(page)).toHaveValue('1.6');
  await height(page).press('End');
  expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).toBe(saved);
  await reloadPlanner(page); await enterLayout(page);
  await page.getByRole('button',{name:'一人称',exact:true}).click();
  if (test.info().project.name === 'mobile') {
    await page.getByRole('button', { name: '目線調整を開く', exact: true }).click();
  }
  await expect(height(page)).toHaveValue('1.6');
  expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).toBe(saved);
});

test('天井が低い図面では目の高さの上限と初期値を合わせる', async ({ page }) => {
  const plan={version:1,name:'低い天井',w:5,d:5,h:.5,wallThickness:.1,floors:[{id:'floor',kind:'room',points:[[0,0],[5,0],[5,5],[0,5]]}],walls:[]};
  await page.addInitScript(plan=>localStorage.setItem('syncterior.personal-room',JSON.stringify({version:2,room:{planKey:'custom',customPlan:plan,items:[]}})),plan);
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`); await enterLayout(page);
  await page.getByRole('button',{name:'一人称',exact:true}).click();
  if (test.info().project.name === 'mobile') {
    await page.getByRole('button', { name: '目線調整を開く', exact: true }).click();
  }
  await expect(height(page)).toBeEnabled();
  await expect(height(page)).toHaveAttribute('max','0.35');
  await expect(height(page)).toHaveValue('0.35');
  await height(page).press('Home'); await expect(height(page)).toHaveValue('0.2');
  await page.getByRole('button',{name:'目の高さを戻す',exact:true}).click();
  await expect(height(page)).toHaveValue('0.35');
});

import { test, expect, waitForSceneToSettle } from './fixtures/test.js';
import { enterLayout, reloadLayout } from './fixtures/workspace.js';
import { editablePlan } from './fixtures/plan-edit.js';
import { textureImage, observeTextureUploads } from './fixtures/surface-image.js';

for (const [name, width] of [['デスクトップ',1440],['モバイル幅',390]]) {
  test(`${name}で取り込んだ素材を実WebGLの床壁へ描画し再読込でも維持する`, async ({ page }, info) => {
    await page.setViewportSize({width,height:950});
    await observeTextureUploads(page);
    await page.addInitScript(plan => {
      if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan}));
    },editablePlan);
    await page.goto('/planner'); await enterLayout(page); await waitForSceneToSettle(page);
    const controls = page.getByRole('group',{name:'床・壁のテクスチャ',exact:true});
    const canvas = page.locator('canvas');
    await controls.getByRole('combobox', { name: '壁の表示', exact: true }).selectOption('solid');
    await waitForSceneToSettle(page);
    const before = await canvas.screenshot();
    const image = await textureImage(page);
    await controls.getByLabel('床の画像を取り込む',{exact:true}).setInputFiles(image);
    await expect(controls.getByRole('status')).toHaveText('素材を取り込みました。');
    await expect.poll(() => page.evaluate(() => window.textureUploads.filter(([w,h])=>w===128 && h===64).length)).toBeGreaterThan(0);
    await expect.poll(async () => before.equals(await canvas.screenshot())).toBe(false);
    await waitForSceneToSettle(page);
    const floor = await canvas.screenshot();
    await controls.getByLabel('壁の画像を取り込む',{exact:true}).setInputFiles(image);
    await expect.poll(async () => page.evaluate(() => {
      const {surfaces} = JSON.parse(localStorage.getItem('syncterior.personal-room'));
      return surfaces.floor === surfaces.wall;
    })).toBe(true);
    await expect.poll(async () => floor.equals(await canvas.screenshot())).toBe(false);
    await waitForSceneToSettle(page);
    await info.attach('取り込んだ床・壁の素材',{body:await canvas.screenshot(),contentType:'image/png'});
    const saved = await page.evaluate(()=>JSON.parse(localStorage.getItem('syncterior.personal-room')).surfaces);
    await reloadLayout(page); await waitForSceneToSettle(page);
    await expect.poll(() => page.evaluate(() => window.textureUploads.filter(([w,h])=>w===128 && h===64).length)).toBeGreaterThan(0);
    await expect(controls.getByRole('combobox', { name: '床', exact: true })).toHaveValue(saved.floor);
    await expect(controls.getByRole('combobox', { name: '壁', exact: true })).toHaveValue(saved.wall);
    await expect(controls.getByRole('alert')).toHaveCount(0);
    // 参照の選択だけでなく、復元後も画像が実際に描かれていることを比較する。
    const restored = await canvas.screenshot();
    await controls.getByRole('combobox', { name: '床', exact: true }).selectOption('natural');
    await controls.getByRole('combobox', { name: '壁', exact: true }).selectOption('white');
    await expect.poll(async () => restored.equals(await canvas.screenshot())).toBe(false);
  });

  test(`${name}で図面に記録した方位を3Dカメラに追随させ平面図では図面の角度で表示する`, async ({ page }) => {
    await page.setViewportSize({width,height:950});
    await page.addInitScript(plan=>{
      if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan}));
    },{...editablePlan,north:90});
    await page.goto('/planner'); await enterLayout(page); await waitForSceneToSettle(page);
    const arrow = page.locator('.canvas-status .north-view-indicator > g');
    await expect(arrow).toBeVisible();
    const before = await arrow.getAttribute('transform');
    const canvas = await page.locator('canvas').boundingBox();
    // 家具のない空いた場所からOrbitControlsの回転を行う。
    await page.mouse.move(canvas.x+canvas.width*.8,canvas.y+canvas.height*.2);
    await page.mouse.down(); await page.mouse.move(canvas.x+canvas.width*.5,canvas.y+canvas.height*.2,{steps:6}); await page.mouse.up();
    await expect(arrow).not.toHaveAttribute('transform',before);
    await waitForSceneToSettle(page);
    await page.getByRole('button',{name:'平面図',exact:true}).click();
    await expect(page.locator('.canvas-status .north-view-indicator > g')).toHaveAttribute('transform','rotate(90 50 50)');
    await expect(page.getByRole('button',{name:'方位を設定',exact:true})).toHaveCount(0);
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('syncterior.drawing')).plan.north)).toBe(90);
  });
}

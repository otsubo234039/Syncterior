import { test, expect, drawCalls, waitForSceneToSettle } from './fixtures/test.js';
import { addCatalogItem, openLayout } from './fixtures/workspace.js';
for (const [name,width] of [['デスクトップ',1440],['モバイル幅',390]]) {
  test(`${name}で一人称のキー移動・見回し・停止と通常視点への復帰を実3Dで操作できる`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('syncterior.personal-room',JSON.stringify({version:1,room:{planKey:'studio',items:[]}})));
    await page.setViewportSize({width,height:900}); await openLayout(page);
    await addCatalogItem(page, 'デスク');
    // 正面の家具を目印にする。無地の壁だけでは横移動しても同じ画像になる。
    await page.getByLabel('左右位置 (X)').fill('0');
    await page.getByLabel('前後位置 (Z)').fill('-1.5');
    const saved = await page.evaluate(()=>localStorage.getItem('syncterior.personal-room'));
    const canvas=page.locator('canvas'); await canvas.scrollIntoViewIfNeeded(); await waitForSceneToSettle(page);
    await page.getByRole('button',{name:'一人称',exact:true}).click();
    await expect(canvas).toHaveAttribute('aria-label','一人称視点の操作');
    await expect(canvas).toBeFocused(); await waitForSceneToSettle(page);
    for (const code of ['KeyW','ArrowDown','KeyA','ArrowRight']) {
      await page.getByRole('button',{name:'3D',exact:true}).click();
      await page.getByRole('button',{name:'一人称',exact:true}).click();
      await waitForSceneToSettle(page);
      const before=await canvas.screenshot(), count=await drawCalls(page);
      await page.keyboard.down(code);
      try { await expect.poll(()=>drawCalls(page)).toBeGreaterThan(count+3); }
      finally { await page.keyboard.up(code); }
      await waitForSceneToSettle(page);
      expect(before.equals(await canvas.screenshot()),`${code}で視点位置が変わる`).toBe(false);
    }
    const box=await canvas.boundingBox(), before=await canvas.screenshot();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2); await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+40,box.y+box.height/2+30,{steps:4}); await page.mouse.up();
    await waitForSceneToSettle(page); expect(before.equals(await canvas.screenshot())).toBe(false);
    await page.keyboard.down('KeyW');
    await page.getByLabel('左右位置 (X)').focus();
    await waitForSceneToSettle(page); await page.keyboard.up('KeyW');
    const stopped=await canvas.screenshot();
    await page.keyboard.press('ArrowRight');
    await waitForSceneToSettle(page);
    expect(stopped.equals(await canvas.screenshot()),'入力欄の矢印キーで視点が移動しない').toBe(true);
    await canvas.focus(); await page.keyboard.press('Escape');
    await expect(page.getByRole('button',{name:'3D',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(canvas).not.toHaveAttribute('aria-label','一人称視点の操作');
    await waitForSceneToSettle(page);
    expect(await page.evaluate(()=>localStorage.getItem('syncterior.personal-room'))).toBe(saved);
    await page.getByRole('button',{name:'一人称',exact:true}).click();
    await page.getByRole('button',{name:'平面図',exact:true}).click();
    await expect(canvas).toBeHidden();
    await expect(page.getByLabel('部屋の平面図', { exact: true })).toBeVisible();
    await expect(canvas).not.toHaveAttribute('aria-label','一人称視点の操作');
    await waitForSceneToSettle(page);
    await page.getByRole('button',{name:'3D',exact:true}).click(); await waitForSceneToSettle(page);
    await expect(canvas).toBeVisible();
    await expect(canvas).not.toHaveAttribute('aria-label','一人称視点の操作');
    const returned = await canvas.screenshot();
    await page.keyboard.press('KeyW');
    await waitForSceneToSettle(page);
    expect(returned.equals(await canvas.screenshot()), '通常視点へ戻った後は一人称のキー移動をしない').toBe(true);
    expect(await page.evaluate(()=>localStorage.getItem('syncterior.personal-room'))).toBe(saved);
  });
}

test('スマホ版の一人称で方向ボタンを押している間だけ移動する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLayout(page, '/mobile?layout=mobile');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  const canvas = page.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  await waitForSceneToSettle(page);
  await page.getByRole('button', { name: '一人称', exact: true }).click();
  const moveButton = page.getByRole('button', { name: '前へ移動', exact: true });
  await expect(moveButton).toBeVisible();
  await waitForSceneToSettle(page);
  const before = await canvas.screenshot();
  const calls = await drawCalls(page);
  const bounds = await moveButton.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  try {
    await expect.poll(() => drawCalls(page)).toBeGreaterThan(calls + 3);
  } finally {
    await page.mouse.up();
  }
  await waitForSceneToSettle(page);
  expect(before.equals(await canvas.screenshot()), '移動ボタンの押下中に視点位置が変わる').toBe(false);
});

for (const [name,width,layout] of [['PC版',1440,'desktop'],['スマホ版',390,'mobile']]) {
  test(`${name}で目の高さを変えても現在地と見回した向きを維持し、通常視点へ復帰できる`, async ({ page }) => {
    const desk={id:'desk-eye',type:'desk',name:'デスク',w:1.2,d:.6,h:.74,color:'#a0785a',x:0,z:-1.5,rot:0};
    await page.addInitScript(item=>localStorage.setItem('syncterior.personal-room',JSON.stringify({version:1,room:{planKey:'studio',items:[item]}})),desk);
    await page.setViewportSize({width,height:900}); await openLayout(page,`/planner?layout=${layout}`);
    await page.getByRole('button',{name:'一人称',exact:true}).click();
    const canvas=page.locator('canvas'), slider=page.getByRole('slider',{name:'目の高さ',exact:true});
    await expect(slider).toBeEnabled(); await waitForSceneToSettle(page);
    // 移動と見回しの後に撮り、スライダーが開始位置へ戻す不具合も検出する。
    await canvas.focus(); const count=await drawCalls(page); await page.keyboard.down('KeyD');
    try { await expect.poll(()=>drawCalls(page)).toBeGreaterThan(count+3); } finally { await page.keyboard.up('KeyD'); }
    const box=await canvas.boundingBox();
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5); await page.mouse.down();
    await page.mouse.move(box.x+box.width*.5+25,box.y+box.height*.5+20,{steps:4}); await page.mouse.up();
    const captureScene = async () => {
      // 要素のスクリーンショットには重なるHTMLとフォーカス枠も写る。
      // 視点を動かさず、Canvas外の同じボタンにフォーカスとホバーを揃える。
      const viewButton=page.getByRole('button',{name:'一人称',exact:true});
      await viewButton.focus(); await viewButton.hover();
      await waitForSceneToSettle(page);
      return canvas.screenshot();
    };
    const original=await captureScene(), saved=await page.evaluate(()=>localStorage.getItem('syncterior.personal-room'));
    await slider.press('End'); await expect(slider).toHaveValue('2.2');
    expect(original.equals(await captureScene()),'高さが変わって描画も変わる').toBe(false);
    await page.getByRole('button',{name:'目の高さを戻す',exact:true}).click();
    await expect(slider).toHaveValue('1.6');
    const restored=await captureScene();
    await test.info().attach('高さを変更する前の視点',{body:original,contentType:'image/png'});
    await test.info().attach('高さを戻した視点',{body:restored,contentType:'image/png'});
    expect(original.equals(restored),'高さだけを戻すと同じ位置・向きの描画へ戻る').toBe(true);
    await canvas.focus(); await page.keyboard.press('Escape');
    await expect(slider).toHaveCount(0);
    await expect(canvas).not.toHaveAttribute('aria-label','一人称視点の操作');
    await waitForSceneToSettle(page);
    expect(await page.evaluate(()=>localStorage.getItem('syncterior.personal-room'))).toBe(saved);
  });
}

import { test, expect } from './fixtures/test.js';
import { editablePlan } from './fixtures/plan-edit.js';
import { enterLayout } from './fixtures/workspace.js';

function overlaps(a,b) {
  return a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
}

for (const [name,width,layout] of [['PC版',1440,'desktop'],['PC版の報告画像の幅',1085,'desktop'],['PC版の狭い幅',390,'desktop'],['スマホ版',390,'mobile']]) {
  test(`${name}で案内と方位を重ねず、平面図の目盛や3Dの操作案内を読める`, async ({ page },info) => {
    await page.setViewportSize({width,height:950});
    await page.addInitScript(plan=>localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan})),{...editablePlan,north:90});
    await page.goto(`/planner?layout=${layout}`); await enterLayout(page);
    for (const [view,text] of [['3D','3D・ドラッグで視点を変更'],['平面図',/^平面図・1目盛 /],['一人称',/移動/]]) {
      await page.getByRole('button',{name:view,exact:true}).click();
      const label=page.locator('.canvas-label'), mark=page.locator('.canvas-status .north-view-indicator');
      await expect(label).toHaveText(text); await expect(mark).toBeVisible();
      const [labelBox,markBox,toolsBox,wrapBox]=await Promise.all([label.boundingBox(),mark.boundingBox(),page.locator('.canvas-tools').boundingBox(),page.locator('.canvas-wrap').boundingBox()]);
      expect(overlaps(labelBox,markBox),'案内と方位が重ならない').toBe(false);
      expect(overlaps(labelBox,toolsBox),'案内と操作ボタンが重ならない').toBe(false);
      expect(overlaps(markBox,toolsBox),'方位と操作ボタンが重ならない').toBe(false);
      if (layout === 'desktop' && wrapBox.width > 522) {
        expect(Math.abs(labelBox.y-toolsBox.y),'余裕がある幅では案内を操作ボタンと同じ上端に保つ').toBeLessThanOrEqual(2);
      }
      expect(markBox.y,'方位だけを案内の下へ置く').toBeGreaterThanOrEqual(labelBox.y+labelBox.height+6);
      expect(labelBox.width).toBeGreaterThan(120);
      expect(labelBox.x).toBeGreaterThanOrEqual(wrapBox.x);
      expect(labelBox.x+labelBox.width).toBeLessThanOrEqual(wrapBox.x+wrapBox.width);
      expect(await label.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
      await info.attach(`${view}の案内と方位`,{body:await page.screenshot(),contentType:'image/png'});
    }
  });
}

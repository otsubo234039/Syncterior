import { openImageImport, finishDrawingReplacement } from './workspace.js';
import { expect } from './test.js';

export const editablePlan = {
  version: 1, name: '手直し用の間取り', w: 8, d: 6, h: 2.5, wallThickness: .12,
  floors: [{ id: 'floor', kind: 'room', points: [[0,0],[8,0],[8,6],[0,6]] }],
  walls: [{ id: 'wall', start: [1,1], end: [7,1], thicknessRatio: 2, openings: [] }],
};
export async function seedEditablePlan(page, items = [], plan = editablePlan) {
  await page.addInitScript(({ plan, items }) => { if (!localStorage.getItem('syncterior.personal-room')) localStorage.setItem('syncterior.personal-room', JSON.stringify({ version: 2, room: { planKey: 'custom', customPlan: plan, items } })); }, { plan, items });
}
export const savedPlan = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
export const editDrawing = page => page.getByRole('group', { name: '下絵と間取りの編集図', exact: true });
export async function pickEditPoint(page, point) {
  const drawing = editDrawing(page);
  await drawing.scrollIntoViewIfNeeded();
  // 実マウスのクリックはブラウザの入力側で座標が量子化され、補正のような
  // 精密な検証で誤差が出る。同じPointerEvent経路を正確な座標で発火させる。
  // elementFromPointで実クリックと同じ最前面の要素へ届け、壁などの
  // 子要素のハンドラも実クリック同様に通す。
  await drawing.evaluate((svg, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    const target = document.elementFromPoint(p.x, p.y) ?? svg;
    // 実クリック同様に図面へフォーカスを移し、Escapeなどのキー操作を有効にする。
    svg.focus({ preventScroll: true });
    // 合成ポインタイベントには実在するポインターがないため、キャプチャ要求は無効化する。
    const capture = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function () {};
    try {
      for (const type of ['pointerdown', 'pointerup']) {
        target.dispatchEvent(new PointerEvent(type, {
          bubbles: true, clientX: p.x, clientY: p.y, button: 0, buttons: type === 'pointerdown' ? 1 : 0,
          pointerId: 1, isPrimary: true }));
      }
    } finally { Element.prototype.setPointerCapture = capture; }
  }, point);
}
export async function importDrawingImage(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 150;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0,0,200,150);
    ctx.strokeRect(25,25,150,100); return canvas.toDataURL('image/png').split(',')[1];
  });
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: 'drawing.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  await page.getByRole('button', { name: '図面へ変換', exact: true }).click();
  await finishDrawingReplacement(page);
  await page.getByRole('region', { name: '図面の編集', exact: true }).waitFor();
}

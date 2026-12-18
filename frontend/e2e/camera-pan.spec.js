import { openLayout } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';

test('視点移動の矢印を十字に並べ、Undo・Redoと重ねず通常3Dだけで表示する', async ({ page }) => {
  await openLayout(page);
  const group = page.getByRole('group', { name: '視点の平行移動' });
  await expect(group).toBeVisible();
  await group.scrollIntoViewIfNeeded();
  const button = word => group.getByRole('button', { name: `視点を${word}へ移動`, exact: true });
  const boxes = await Promise.all(['前', '後ろ', '左', '右'].map(word => button(word).boundingBox()));
  const historyButtons = await Promise.all(['元に戻す', 'やり直す'].map(name => page.getByRole('button', { name, exact: true }).boundingBox()));
  for (const pan of boxes) for (const history of historyButtons) {
    const overlapX = Math.min(pan.x + pan.width, history.x + history.width) - Math.max(pan.x, history.x);
    const overlapY = Math.min(pan.y + pan.height, history.y + history.height) - Math.max(pan.y, history.y);
    expect(overlapX <= 0 || overlapY <= 0).toBe(true);
  }
  const [front, back, left, right] = boxes.map(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }));
  expect(front.x).toBe(back.x); expect(left.y).toBe(right.y);
  expect(front.y).toBeLessThan(left.y); expect(back.y).toBeGreaterThan(left.y);
  expect(left.x).toBeLessThan(front.x); expect(right.x).toBeGreaterThan(front.x);
  await expect(page.getByRole('region', { name: '部屋の3Dプレビュー' })).toBeInViewport();
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(group).toHaveCount(0);
  await page.getByRole('button', { name: '一人称', exact: true }).click();
  await expect(group).toHaveCount(0);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(group).toBeVisible();
});

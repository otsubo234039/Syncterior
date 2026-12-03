import { test, expect } from './fixtures/test.js';
import { openLayout } from './fixtures/workspace.js';

test('スクロールしてもヘッダーのブランドとアカウント操作を表示する', async ({ page }) => {
  await openLayout(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.getByRole('banner').evaluate(node => node.getBoundingClientRect().top)).toBe(0);
  await expect(page.getByRole('banner').getByRole('link', { name: 'ランディングページへ移動' })).toBeInViewport();
  await expect(page.getByRole('banner').getByRole('link', { name: 'ログイン', exact: true })).toBeInViewport();
});

test('左サイドバーをスクロールしても3D画面とページの位置を維持する', async ({ page }) => {
  await openLayout(page);
  const preview = page.getByRole('region', { name: '部屋の3Dプレビュー' });
  const before = await preview.boundingBox();
  const sidebar = page.locator('.sidebar');
  await sidebar.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect.poll(() => sidebar.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await expect.poll(() => preview.boundingBox()).toEqual(before);
  await expect.poll(() => page.evaluate(() => ({ x: window.scrollX, y: window.scrollY,
    overflow: document.documentElement.scrollHeight > innerHeight }))).toEqual({ x: 0, y: 0, overflow: false });
  await expect(preview).toBeInViewport({ ratio: 1 });
  await expect(sidebar.getByRole('button', { name: '保存した個人配置を消去' })).toBeAttached();
});

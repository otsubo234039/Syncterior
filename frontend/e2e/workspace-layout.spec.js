import { test, expect } from './fixtures/test.js';
import { openLayout } from './fixtures/workspace.js';

test('スクロールしてもヘッダーのブランドとアカウント操作を表示する', async ({ page }) => {
  await openLayout(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.getByRole('banner').evaluate(node => node.getBoundingClientRect().top)).toBe(0);
  await expect(page.getByRole('banner').getByRole('link', { name: 'ランディングページへ移動' })).toBeInViewport();
  await expect(page.getByRole('banner').getByRole('link', { name: 'ログイン', exact: true })).toBeInViewport();
});

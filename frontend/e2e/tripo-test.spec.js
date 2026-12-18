import { test, expect } from './fixtures/test.js';

test('Tripo API疎通テスト画面を直接開いて操作できる', async ({ page }) => {
  await page.goto('/tripo-test');

  await expect(page).toHaveURL(/\/tripo-test$/);
  await expect(page).toHaveTitle('Tripo API テスト | シンクテリア');
  await expect(page.getByRole('heading', { name: 'Tripo API 疎通テスト' })).toBeVisible();
  await expect(page.getByLabel('生成元の画像')).toBeVisible();
  await expect(page.getByRole('button', { name: '生成を開始' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'シミュレーターへ戻る' })).toHaveAttribute('href', '/planner');
});

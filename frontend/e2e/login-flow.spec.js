import { test, expect } from './fixtures/test.js';

test('ログイン画面の案内と認証ガード、登録なしの利用導線を確認する', async ({ page }, testInfo) => {
  // 画面幅のエミュレーションとは独立して、端末情報も揃える。
  await page.addInitScript(mobile => Object.defineProperty(navigator, 'userAgentData', {
    configurable: true, value: { mobile },
  }), testInfo.project.name === 'mobile');
  const plannerTitle = testInfo.project.name === 'mobile'
    ? 'シンクテリア / スマホ版'
    : 'シンクテリア / 3Dレイアウト';
  await page.goto('/');
  await expect(page).toHaveTitle('シンクテリア | みんなで同時に部屋づくり');
  await expect(page.getByRole('banner').getByRole('link', { name: 'はじめる' })).toHaveCount(0);

  const heroActions = page.locator('.hero .btns');
  await heroActions.getByRole('link', { name: 'ログイン', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).toHaveTitle('ログイン | シンクテリア');
  await expect(page.getByRole('heading', { name: 'ログイン' })).toBeVisible();
  await page.getByRole('link', { name: '新規登録をご希望の方' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page).toHaveTitle('新規登録 | シンクテリア');
  await expect(page.getByRole('heading', { name: '新規登録' })).toBeVisible();
  await expect(page.getByLabel('メールアドレス')).toBeVisible();
  await expect(page.getByLabel('パスワード')).toBeVisible();

  await page.getByRole('link', { name: 'ログイン', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: 'パスワードをお忘れの方' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page).toHaveTitle('パスワード再設定 | シンクテリア');
  await expect(page.getByRole('heading', { name: 'パスワードをお忘れの方' })).toBeVisible();
  await expect(page.getByRole('list')).toContainText('パスワード再設定の案内');

  await page.getByRole('link', { name: 'ログイン画面へ' }).click();
  await expect(page).toHaveURL(/\/login$/);
  const email = page.getByLabel('メールアドレス');
  const password = page.getByLabel('パスワード');
  await email.fill('test@example.com');
  await password.fill('test-password');
  await expect(email).toHaveValue('test@example.com');
  await expect(password).toHaveValue('test-password');

  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
  await expect(page).toHaveURL(/\/(login|planner)$/);
  await page.goto('/');
  await page.locator('.hero .btns')
    .getByRole('link', { name: '登録なしで試してみる', exact: true }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await expect(page).toHaveTitle(plannerTitle);

  if (testInfo.project.name === 'mobile') await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('banner').getByRole('link', { name: 'ログイン', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'ログイン' })).toBeVisible();
});
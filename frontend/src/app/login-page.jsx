import React from 'react';
import { SIMULATOR_URL } from './landing/config.js';
import { AccountPageLayout } from './account-page-layout';

export function LoginPage() {
  function handleSubmit(event) {
    event.preventDefault();
    window.location.assign(SIMULATOR_URL);
  }

  return (
    <AccountPageLayout>
      <section className="login-card" aria-labelledby="login-title">
        <p className="login-eyebrow">SYNCTERIOR</p>
        <h1 id="login-title">ログイン</h1>
        <p className="login-description">アカウントをお持ちの方はこちらからログインできます。</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            メールアドレス
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            パスワード
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <button type="submit">ログイン</button>
        </form>
        <div className="login-account-links">
          <a href="/register">新規登録をご希望の方</a>
          <a href="/forgot-password">パスワードをお忘れの方</a>
        </div>
        <p className="login-guest">
          登録なしで使う場合は <a href={SIMULATOR_URL}>シミュレーターを試す</a>
        </p>
        <a className="login-back" href="/">トップページへ戻る</a>
      </section>
    </AccountPageLayout>
  );
}

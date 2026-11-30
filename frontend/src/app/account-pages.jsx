import React from 'react';
import { SIMULATOR_URL } from './landing/config.js';
import { AccountPageLayout } from './account-page-layout';

export function RegistrationPage() {
  function handleSubmit(event) {
    event.preventDefault();
    window.location.assign(SIMULATOR_URL);
  }

  return (
    <AccountPageLayout>
      <section className="login-card" aria-labelledby="register-title">
        <p className="login-eyebrow">SYNCTERIOR</p>
        <h1 id="register-title">新規登録</h1>
        <p className="login-description">メールアドレスとパスワードを入力してください。</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label>
            メールアドレス
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>
            パスワード
            <input type="password" name="password" autoComplete="new-password" required />
          </label>
          <button type="submit">新規登録</button>
        </form>
        <p className="login-guest">
          アカウントをお持ちの方は <a href="/login">ログイン</a>
        </p>
        <a className="login-back" href="/">トップページへ戻る</a>
      </section>
    </AccountPageLayout>
  );
}

export function PasswordHelpPage() {
  return (
    <AccountPageLayout>
      <section className="login-card" aria-labelledby="password-help-title">
        <p className="login-eyebrow">SYNCTERIOR</p>
        <h1 id="password-help-title">パスワードをお忘れの方</h1>
        <p className="login-description">パスワードを再設定する際は、次の手順をご確認ください。</p>
        <ol className="login-steps">
          <li>ログインに使用したメールアドレスをご確認ください。</li>
          <li>パスワード再設定の案内に従って、新しいパスワードを設定してください。</li>
        </ol>
        <p className="login-guest">
          パスワードを思い出した方は <a href="/login">ログイン画面へ</a>
        </p>
        <a className="login-back" href="/">トップページへ戻る</a>
      </section>
    </AccountPageLayout>
  );
}

import React, { useState } from 'react';
import { SIMULATOR_URL } from './landing/config.js';
import { AccountPageLayout } from './account-page-layout';
import { ConfirmCodeForm, FormError, useReloadOnBackForward } from './account-pages';
import { authConfigured, authErrorMessage, confirmRegistration, signInWithEmail, signInWithGoogle, useAuth } from './auth';

export function LoginPage() {
  useReloadOnBackForward();
  const auth = useAuth();
  const [step, setStep] = useState('form'); // 'form' | 'confirm'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    // Cognito の設定がない環境(自動テストなど)は、今までどおりデモとして進む
    if (!authConfigured) {
      window.location.assign(SIMULATOR_URL);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const result = await signInWithEmail(email, password);
      if (result.step === 'done') {
        // replace: 履歴にログイン画面を残さない(「戻る」で入力済みのログイン画面に戻らないように)
        window.location.replace(SIMULATOR_URL);
        return;
      }
      if (result.step === 'confirm') {
        setStep('confirm');
      } else {
        setError('このアカウントはこの画面からログインできません。管理者に問い合わせてください。');
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setError('');
    // Cognito の設定がない環境(Vercel の設定前の本番、自動テストなど)では、ボタンは見せるが案内だけ出す
    if (!authConfigured) {
      setError('Google でのログインは準備中です。メールアドレスでログインするか、登録なしでシミュレーターをお試しください。');
      return;
    }
    setBusy(true);
    try {
      const result = await signInWithGoogle(); // ふつうは Google の画面へ移動する
      if (result.step === 'done') window.location.replace(SIMULATOR_URL);
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  async function handleConfirm(code) {
    const result = await confirmRegistration(email, code, password);
    if (result.step === 'done') window.location.replace(SIMULATOR_URL);
    else setStep('form');
  }

  async function handleSignOut() {
    setError('');
    setBusy(true);
    try {
      await auth.signOut(); // ログアウト後はトップページへ移動する
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  // ログイン済みの人には、入力欄の代わりに「ログイン中」とログアウトを出す
  if (authConfigured && auth.ready && auth.user && step === 'form') {
    return (
      <AccountPageLayout>
        <section className="login-card" aria-labelledby="login-title">
          <p className="login-eyebrow">SYNCTERIOR</p>
          <h1 id="login-title">ログイン中</h1>
          <p className="login-description">{auth.user.email ? `${auth.user.email} でログインしています。` : 'ログインしています。'}</p>
          <div className="login-form">
            <button type="button" onClick={() => window.location.assign(SIMULATOR_URL)} disabled={busy}>シミュレーターへ進む</button>
            <button
              type="button"
              className="login-signout"
              onClick={handleSignOut}
              disabled={busy}
              style={{ background: '#fff', color: '#1f2937', border: '1px solid #d1d5db' }}
            >
              {busy ? 'ログアウト中…' : 'ログアウト'}
            </button>
            <FormError message={error} />
          </div>
          <a className="login-back" href="/">トップページへ戻る</a>
        </section>
      </AccountPageLayout>
    );
  }

  if (step === 'confirm') {
    return (
      <AccountPageLayout>
        <section className="login-card" aria-labelledby="login-title">
          <p className="login-eyebrow">SYNCTERIOR</p>
          <h1 id="login-title">メールアドレスの確認</h1>
          <ConfirmCodeForm email={email} onConfirm={handleConfirm} submitLabel="確認してログイン" />
          <a className="login-back" href="/">トップページへ戻る</a>
        </section>
      </AccountPageLayout>
    );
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
            <input type="email" name="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label>
            パスワード
            <input type="password" name="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          <FormError message={error} />
          <button type="submit" disabled={busy}>{busy ? 'ログイン中…' : 'ログイン'}</button>
        </form>
        <>
          <div className="login-divider" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '1rem 0', color: '#6b7280', fontSize: '0.8125rem' }}>
            <span style={{ flex: 1, height: 1, background: '#e5e7eb' }} />
            または
            <span style={{ flex: 1, height: 1, background: '#e5e7eb' }} />
          </div>
          <button
            type="button"
            className="login-google"
            onClick={handleGoogle}
            disabled={busy}
            style={{ width: '100%', padding: '0.75rem', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', color: '#1f2937', fontWeight: 600, cursor: busy ? 'default' : 'pointer' }}
          >
            Google でログイン
          </button>
          <p className="login-description" style={{ marginTop: '0.5rem', fontSize: '0.75rem' }}>学校の Google アカウントは使えない場合があります。個人の Gmail をご利用ください。</p>
        </>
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

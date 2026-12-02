import React, { useEffect, useState } from 'react';
import { SIMULATOR_URL } from './landing/config.js';
import { AccountPageLayout } from './account-page-layout';
import {
  authConfigured,
  authErrorMessage,
  confirmPasswordReset,
  confirmRegistration,
  registerWithEmail,
  requestPasswordReset,
  resendRegistrationCode,
} from './auth';

const PASSWORD_HINT = '8文字以上で、大文字・小文字・数字・記号をそれぞれ1つ以上含めてください。';

// ブラウザの「戻る」で、前に見ていた画面がそのまま出てきたとき(入力済み・「ログイン中…」のまま止まった画面)は、
// 読み込み直して今のログイン状態で表示し直す。入力欄に残ったパスワードも消える
export function useReloadOnBackForward() {
  useEffect(() => {
    function handlePageShow(event) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);
}

// エラー文(なければ何も出さない)
export function FormError({ message }) {
  if (!message) return null;
  return <p className="login-error" role="alert" style={{ color: '#b42318', fontSize: '0.875rem', margin: 0 }}>{message}</p>;
}

// メールに届いた確認コードを入れる欄(ログイン画面と新規登録画面で共通)
export function ConfirmCodeForm({ email, onConfirm, submitLabel = '確認する' }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await onConfirm(code.trim());
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setError('');
    setNotice('');
    try {
      await resendRegistrationCode(email);
      setNotice('確認コードを再送しました。');
    } catch (err) {
      setError(authErrorMessage(err));
    }
  }

  return <>
    <p className="login-description">{email} に届いた確認コード(6桁)を入力してください。</p>
    <form className="login-form" onSubmit={handleSubmit}>
      <label>
        確認コード
        <input type="text" name="code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={e => setCode(e.target.value)} />
      </label>
      <FormError message={error} />
      {notice && <p className="login-description" role="status">{notice}</p>}
      <button type="submit" disabled={busy}>{busy ? '確認中…' : submitLabel}</button>
    </form>
    <p className="login-guest">
      メールが届かない場合は <a href="#" onClick={e => { e.preventDefault(); handleResend(); }}>確認コードを再送</a>
    </p>
  </>;
}

export function RegistrationPage() {
  useReloadOnBackForward();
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
      const result = await registerWithEmail(email, password);
      if (result.step === 'confirm') setStep('confirm');
      else window.location.replace('/login');
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(code) {
    const result = await confirmRegistration(email, code, password);
    // replace: 履歴に登録画面を残さない(「戻る」で入力済みの登録画面に戻らないように)
    window.location.replace(result.step === 'done' ? SIMULATOR_URL : '/login');
  }

  if (step === 'confirm') {
    return (
      <AccountPageLayout>
        <section className="login-card" aria-labelledby="register-title">
          <p className="login-eyebrow">SYNCTERIOR</p>
          <h1 id="register-title">メールアドレスの確認</h1>
          <ConfirmCodeForm email={email} onConfirm={handleConfirm} submitLabel="登録を完了する" />
          <a className="login-back" href="/">トップページへ戻る</a>
        </section>
      </AccountPageLayout>
    );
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
            <input type="email" name="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label>
            パスワード
            <input type="password" name="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          {authConfigured && <p className="login-description">{PASSWORD_HINT}</p>}
          <FormError message={error} />
          <button type="submit" disabled={busy}>{busy ? '登録中…' : '新規登録'}</button>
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
  useReloadOnBackForward();
  const [step, setStep] = useState('email'); // 'email' | 'reset' | 'done'
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function handleRequest(event) {
    event.preventDefault();
    run(async () => {
      await requestPasswordReset(email);
      setStep('reset');
    });
  }

  function handleReset(event) {
    event.preventDefault();
    run(async () => {
      await confirmPasswordReset(email, code.trim(), newPassword);
      setStep('done');
    });
  }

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
        {authConfigured && step === 'email' && (
          <form className="login-form" onSubmit={handleRequest}>
            <label>
              メールアドレス
              <input type="email" name="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            <FormError message={error} />
            <button type="submit" disabled={busy}>{busy ? '送信中…' : '再設定コードを送る'}</button>
          </form>
        )}
        {authConfigured && step === 'reset' && (
          <form className="login-form" onSubmit={handleReset}>
            <p className="login-description">{email} に届いた確認コードと、新しいパスワードを入力してください。</p>
            <label>
              確認コード
              <input type="text" name="code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={e => setCode(e.target.value)} />
            </label>
            <label>
              新しいパスワード
              <input type="password" name="new-password" autoComplete="new-password" required value={newPassword} onChange={e => setNewPassword(e.target.value)} />
            </label>
            <p className="login-description">{PASSWORD_HINT}</p>
            <FormError message={error} />
            <button type="submit" disabled={busy}>{busy ? '設定中…' : 'パスワードを再設定する'}</button>
          </form>
        )}
        {authConfigured && step === 'done' && (
          <p className="login-description" role="status">パスワードを再設定しました。新しいパスワードでログインしてください。</p>
        )}
        <p className="login-guest">
          パスワードを思い出した方は <a href="/login">ログイン画面へ</a>
        </p>
        <a className="login-back" href="/">トップページへ戻る</a>
      </section>
    </AccountPageLayout>
  );
}

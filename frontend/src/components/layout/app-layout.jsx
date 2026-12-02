import React, { useState } from 'react';
import { House } from 'lucide-react';
import { authErrorMessage, useAuth } from '../../app/auth';

export function getLandingUrl() {
  return import.meta.env.VITE_LANDING_URL ?? '/';
}

export function AppLayout({ children }) {
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  async function handleSignOut() {
    setSignOutError('');
    setSigningOut(true);
    try {
      await auth.signOut();
    } catch (error) {
      setSignOutError(authErrorMessage(error));
      setSigningOut(false);
    }
  }

  return <div className="app">
  <header><a className="brand" href={getLandingUrl()} aria-label="ランディングページへ移動"><div className="brand-mark"><House size={20} /></div><div><div className="brand-title">シンク<span>テリア</span></div></div></a><div className="header-right"><span className="save-label">プロトタイプ</span>{signOutError && <span className="header-signout-error" role="alert">{signOutError}</span>}{auth.ready && (auth.user ? <button className="header-auth-action" type="button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? 'ログアウト中…' : 'ログアウト'}</button> : <a className="header-auth-action" href="/login">ログイン</a>)}</div></header>
<main>{children}</main>
  <footer><span>シンクテリア © 2026</span><span>家具寸法は目安です。実際の製品寸法をご確認ください。</span></footer>
</div>;
}

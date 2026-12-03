import React from 'react';
import { House } from 'lucide-react';

export function getLandingUrl() {
  return import.meta.env.VITE_LANDING_URL ?? '/';
}

export function AppLayout({ children, accountReady, user, signingOut, signOutError, onSignOut }) {
  return <div className="app">
  <header><a className="brand" href={getLandingUrl()} aria-label="ランディングページへ移動"><div className="brand-mark"><House size={20} /></div><div><div className="brand-title">シンク<span>テリア</span></div></div></a><div className="header-right"><span className="save-label">プロトタイプ</span>{signOutError && <span className="header-signout-error" role="alert">{signOutError}</span>}{accountReady && (user ? <button className="header-auth-action" type="button" onClick={onSignOut} disabled={signingOut}>{signingOut ? 'ログアウト中…' : 'ログアウト'}</button> : <a className="header-auth-action" href="/login">ログイン</a>)}</div></header>
<main>{children}</main>
  <footer><span>シンクテリア © 2026</span><span>家具寸法は目安です。実際の製品寸法をご確認ください。</span></footer>
</div>;
}

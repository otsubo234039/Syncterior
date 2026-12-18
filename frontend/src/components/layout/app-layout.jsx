import React, { useState } from 'react';
import { House } from 'lucide-react';

export function getLandingUrl() {
  return import.meta.env.VITE_LANDING_URL?.trim() || '/';
}

export function AppLayout({
  children,
  mobilePlanner = false,
  accountReady,
  user,
  signingOut,
  signOutError,
  onSignOut,
}) {
  const [headerSlot, setHeaderSlot] = useState(null);

  return (
    <div className={mobilePlanner ? 'app app-mobile-planner' : 'app'}>
      <header>
        <a
          className="brand"
          href={getLandingUrl()}
          aria-label="ランディングページへ移動"
        >
          <div className="brand-mark">
            <House size={20} />
          </div>
          <div>
            <div className="brand-title">
              シンク<span>テリア</span>
            </div>
          </div>
        </a>

        <div className="header-right">
          <span className="save-label">プロトタイプ</span>

          {!mobilePlanner && signOutError && (
            <span className="header-signout-error" role="alert">
              {signOutError}
            </span>
          )}

          {!mobilePlanner && accountReady && (
            user ? (
              <button
                className="header-auth-action"
                type="button"
                onClick={onSignOut}
                disabled={signingOut}
              >
                {signingOut ? 'ログアウト中…' : 'ログアウト'}
              </button>
            ) : (
              <a className="header-auth-action" href="/login">
                ログイン
              </a>
            )
          )}

          {mobilePlanner && (
            <div className="header-slot" ref={setHeaderSlot} />
          )}
        </div>
      </header>

      <main>
        {typeof children === 'function'
          ? children(headerSlot, {
              accountReady,
              user,
              signingOut,
              signOutError,
              onSignOut,
            })
          : children}
      </main>

      <footer>
        <span>シンクテリア © 2026</span>
        <span>
          家具寸法は目安です。実際の製品寸法をご確認ください。
        </span>
      </footer>
    </div>
  );
}
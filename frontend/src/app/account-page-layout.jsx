import React from 'react';
import './login-page.css';

export function AccountPageLayout({ children }) {
  return (
    <div className="login-page">
      <header className="login-header">
        <a className="login-logo" href="/">シンク<span>テリア</span></a>
      </header>
      <main className="login-main">{children}</main>
      <footer className="login-footer">シンクテリア © 2026</footer>
    </div>
  );
}

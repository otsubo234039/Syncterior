import React from 'react';
import { House } from 'lucide-react';

export function getLandingUrl() {
  return import.meta.env.VITE_LANDING_URL ?? '/';
}

export function AppLayout({
  children
}) {
  return <div className="app">
  <header><a className="brand" href={getLandingUrl()} aria-label="ランディングページへ移動"><div className="brand-mark"><House size={20} /></div><div><div className="brand-title">シンク<span>テリア</span></div></div></a><div className="header-right"><span className="save-label">プロトタイプ</span></div></header>
<main>{children}</main>
  <footer><span>シンクテリア © 2026</span><span>家具寸法は目安です。実際の製品寸法をご確認ください。</span></footer>
</div>;
}

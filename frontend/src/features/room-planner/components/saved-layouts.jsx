import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Save } from 'lucide-react';
import { PlanView } from './plan-view';
import { plans } from '../data/plans';

function LayoutDialog({ library }) {
  const dialog = useRef(null);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const saving = library.mode === 'save';
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="saved-layout-dialog" aria-labelledby="saved-layout-title"
    onCancel={event => { event.preventDefault(); library.close(); }}>
    <div className="saved-layout-heading">
      <h2 id="saved-layout-title">{saving ? '名前を付けて配置を保存' : '保存した配置を読み込む'}</h2>
      <button type="button" className="sharing-text-button" onClick={library.close}>閉じる</button>
    </div>
    <p className="saved-layout-destination">保存先：{library.label}</p>
    {library.error && <p role="alert">{library.error}</p>}
    {saving ? <form onSubmit={event => { event.preventDefault(); void library.save(name); }}>
      <label className="saved-layout-name">配置の名前<input autoFocus value={name} maxLength={80} required
        onChange={event => setName(event.target.value)} placeholder="例：リビングの配置案" disabled={library.busy} /></label>
      <p>現在の間取り・家具・床と壁の設定を、新しい配置として保存します。</p>
      <button className="sharing-button primary" disabled={library.busy || !name.trim()}>{library.busy ? '保存しています…' : 'この名前で保存'}</button>
    </form> : <>
      {library.busy && <p role="status">読み込んでいます…</p>}
      {!library.busy && !library.error && library.layouts.length === 0 && <p>保存した配置はありません。</p>}
      {library.error && <button className="sharing-button" disabled={library.busy} onClick={() => library.open('load')}>一覧を再読み込み</button>}
      <div className="saved-layout-list" role="radiogroup" aria-label="保存した配置">
        {library.layouts.map(record => {
          const { room } = record.document;
          return <label key={record.id} className="saved-layout-card">
            <input type="radio" name="saved-layout" value={record.id} checked={selected === record.id}
              disabled={library.busy} onChange={() => setSelected(record.id)} />
            <strong>{record.name}</strong>
            <div className="saved-layout-preview" role="img" aria-label={`${record.name}の2Dプレビュー`}>
              <PlanView planKey={room.planKey} plan={room.customPlan ?? plans[room.planKey]} items={room.items}
                editable={false} showGrid={false} preview />
            </div>
            <span>{room.items.length}点の家具 · {new Date(record.createdAt).toLocaleString('ja-JP')}</span>
          </label>;
        })}
      </div>
      <p>読み込むと現在の配置を置き換えます。残したい配置は先に名前を付けて保存してください。</p>
      <button className="sharing-button primary" disabled={library.busy || !library.layouts.some(record => record.id === selected)}
        onClick={() => library.load(selected)}>選択した配置を読み込む</button>
    </>}
  </dialog>;
}

export function SavedLayouts({ library }) {
  return <section className="saved-layouts" aria-label="名前付き配置の保存と読み込み">
    <div className="saved-layout-actions">
      <button className="sharing-button" onClick={() => library.open('save')}><Save size={15} aria-hidden="true" /><span>名前を付けて配置を保存</span></button>
      <button className="sharing-button" onClick={() => library.open('load')}><FolderOpen size={15} aria-hidden="true" /><span>保存した配置を読み込む</span></button>
    </div>
    {library.message && <p role="status">{library.message}</p>}
    {library.mode && <LayoutDialog key={library.mode} library={library} />}
  </section>;
}

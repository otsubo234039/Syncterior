import React, { useState } from 'react';
import { AppWindow, Armchair, BedDouble, Box, BrickWall, DoorOpen, Flower2, Frame, Lamp, Monitor, Plug, RectangleHorizontal, RectangleVertical, Refrigerator, Rows2, Sofa, Square, Trash2, Tv, WashingMachine } from 'lucide-react';
import { plans } from '../data/plans';
import { catalog, categories } from '../data/catalog';
import { surfacePresets, wallModes } from '../data/surfaces';
const furnitureIcons = {
  sofa: Sofa,
  bed: BedDouble,
  table: Box,
  desk: Monitor,
  chair: Armchair,
  tv: Tv,
  fridge: Refrigerator,
  lamp: Lamp,
  rug: RectangleHorizontal,
  carpet: RectangleVertical,
  window: AppWindow,
  frame: Frame,
  plant: Flower2,
  washing: WashingMachine,
  partition: BrickWall,
  doorwall: DoorOpen,
  floor: Square,
  hallfloor: Rows2,
  outlet: Plug
};
export function PlannerSidebar({
  planKey,
  changePlan,
  addItem,
  items,
  selected,
  setSelected,
  removeItem,
  editable = true,
  canAdd = true,
  custom = false,
  wallConvertible = false,
  surfaces,
  changeSurface,
  children
}) {
  const [category, setCategory] = useState(categories[0]);
  const visible = catalog.filter(c => c.category === category);
  return <aside className="sidebar">
    <div className="section-heading"><span className="step">01</span><div><h2>間取りを選ぶ</h2></div></div>
    <div className="plan-list">{Object.entries(plans).map(([key, p]) => <button key={key} disabled={!editable} className={'plan-card ' + (planKey === key ? 'chosen' : '')} onClick={() => changePlan(key)}>
      <div className="plan-sketch"><svg viewBox="0 0 100 70"><path d={key === 'studio' ? 'M15 8 H85 V60 H15 Z' : key === '1ldk' ? 'M8 8 H92 V62 H8 Z M55 8 V62 M8 38 H55' : 'M7 7 H93 V63 H7 Z M58 7 V63 M7 38 H58'} fill="none" stroke="currentColor" strokeWidth="2.5" /><path d={key === 'studio' ? 'M45 60 H57' : key === '1ldk' ? 'M45 62 H56 M55 22 H55' : 'M45 63 H56 M58 20 H58'} stroke="#5b8f78" strokeWidth="4" /></svg></div>
      <div className="plan-info"><strong>{p.name}</strong><span>{p.desc}</span><small>{p.w}m × {p.d}m</small></div><span className="radio-dot">{planKey === key ? '✓' : ''}</span>
    </button>)}</div>
    {surfaces && <div className="surface-controls" role="group" aria-label="床・壁のテクスチャ">
      <div className="section-heading"><span className="step">02</span><div><h2>床・壁のテクスチャ</h2><p>個人編集でのみ適用</p></div></div>
      <label>床<select disabled={!editable} value={surfaces.floor} onChange={event => changeSurface('floor', event.target.value)}>{Object.entries(surfacePresets.floor).filter(([key]) => key !== 'wood' && key !== 'stone').map(([key, preset]) => <option key={key} value={key}>{preset.name}</option>)}</select></label>
      <label>壁<select disabled={!editable} value={surfaces.wall} onChange={event => changeSurface('wall', event.target.value)}>{Object.entries(surfacePresets.wall).map(([key, preset]) => <option key={key} value={key}>{preset.name}</option>)}</select></label>
      <label>壁の表示<select disabled={!editable} value={surfaces.wallMode} onChange={event => changeSurface('wallMode', event.target.value)}>{Object.entries(wallModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>}
    <div className="section-heading furniture-heading"><span className="step">03</span><div><h2>家具・家電を追加</h2><p>{custom ? '選択すると壁に収まる位置に配置' : '選択すると部屋の中央に配置'}</p></div></div>
    <div className="catalog-tabs" role="tablist">{categories.map(c => <button key={c} role="tab" aria-selected={category === c} className={category === c ? 'catalog-tab active' : 'catalog-tab'} onClick={() => setCategory(c)}>{c}</button>)}</div>
    <div className="catalog">{visible.map(c => {
        const Icon = furnitureIcons[c.type] || Box;
        return <button key={c.type} disabled={!editable || !canAdd || (c.wallBacked && !custom && !wallConvertible)} title={c.wallBacked && !custom && !wallConvertible ? '壁の家具は図面モードの間取りでのみ配置できます' : undefined} className="catalog-item" onClick={() => addItem(c)}><span className="catalog-icon"><Icon size={19} /></span><span className="catalog-name">{c.name}<small>{c.w} × {c.d} × {c.h} m</small></span><span className="add">＋</span></button>;
      })}</div>
    {custom && <p className="sharing-limit">家具は床と壁に収まる位置へ追加します。図面から作成した間取りは個人保存のみ対応しています。</p>}
    {wallConvertible && <p className="sharing-limit">仕切り壁などの壁の家具を置くと、間取りが図面データに変換され共有は利用できなくなります。</p>}
    {!canAdd && <p className="sharing-limit" role="status">家具は200点まで配置できます。</p>}
    {children}
    <section className="placed-furniture" role="region" aria-labelledby="placed-furniture-title">
      <div className="section-heading"><span className="step">04</span><div><h2 id="placed-furniture-title">配置中の家具</h2><p>{items.length}点</p></div></div>
      {items.length ? <ul className="placed-furniture-list">{items.map((item, index) => <li key={item.id}>
        <div className={`placed-furniture-card${selected === item.id ? ' selected' : ''}`}>
          <button type="button" className="placed-furniture-select" aria-pressed={selected === item.id}
            aria-label={`${item.name}を選択 (${index + 1})`} onClick={() => setSelected(item.id)}>
            <span className="placed-furniture-name">{item.name}</span>
            <small className="placed-furniture-size">{item.w.toFixed(2)} × {item.d.toFixed(2)} × {item.h.toFixed(2)} m</small>
          </button>
          <button type="button" className="placed-furniture-delete" aria-label={`${item.name}を削除 (${index + 1})`}
            onClick={() => removeItem(item.id)}><Trash2 size={16} /></button>
        </div>
      </li>)}</ul> : <p className="placed-furniture-empty">配置している家具はありません。</p>}
    </section>
   </aside>;
}

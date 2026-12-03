import React, { useState } from 'react';
import { AirVent, AlarmClock, AppWindow, Armchair, BedDouble, BookOpen, Box, BrickWall, Brush, DoorOpen, Droplets, Fan, Flower2, Frame, HardDrive, Keyboard, Lamp, LampDesk, Laptop, Microwave, Monitor, Plug, RectangleHorizontal, RectangleVertical, Refrigerator, Rows2, Sofa, Speaker, Square, SquareStack, Trash2, Tv, WashingMachine } from 'lucide-react';
import { catalog, categories } from '../data/catalog';
import { surfacePresets, wallModes } from '../data/surfaces';
const furnitureIcons = {
  sofa: Sofa,
  bed: BedDouble,
  table: Box,
  desk: Monitor,
  chair: Armchair,
  tv: Tv,
  tvstand: SquareStack,
  fridge: Refrigerator,
  lamp: Lamp,
  rug: RectangleHorizontal,
  carpet: RectangleVertical,
  window: AppWindow,
  frame: Frame,
  plant: Flower2,
  tablelamp: LampDesk,
  washing: WashingMachine,
  partition: BrickWall,
  doorwall: DoorOpen,
  floor: Square,
  hallfloor: Rows2,
  outlet: Plug,
  aircon: AirVent,
  vacuum: Brush,
  fan: Fan,
  humidifier: Droplets,
  microwave: Microwave,
  speaker: Speaker,
  books: BookOpen,
  clock: AlarmClock,
  monitor: Monitor,
  laptop: Laptop,
  desktop: HardDrive,
  keyboard: Keyboard
};
export function PlannerSidebar({
  addItem,
  items,
  selected,
  setSelected,
  removeItem,
  editable = true,
  canAdd = true,
  surfaces,
  changeSurface,
  children
}) {
  const [category, setCategory] = useState(categories[0]);
  const visible = catalog.filter(c => c.category === category);
  return <aside className="sidebar">
    {surfaces && <div className="surface-controls" role="group" aria-label="床・壁のテクスチャ">
      <div className="section-heading"><span className="step">01</span><div><h2>床・壁のテクスチャ</h2></div></div>
      <label>床<select disabled={!editable} value={surfaces.floor} onChange={event => changeSurface('floor', event.target.value)}>{Object.entries(surfacePresets.floor).filter(([key]) => key !== 'wood' && key !== 'stone').map(([key, preset]) => <option key={key} value={key}>{preset.name}</option>)}</select></label>
      <label>壁<select disabled={!editable} value={surfaces.wall} onChange={event => changeSurface('wall', event.target.value)}>{Object.entries(surfacePresets.wall).map(([key, preset]) => <option key={key} value={key}>{preset.name}</option>)}</select></label>
      <label>壁の表示<select disabled={!editable} value={surfaces.wallMode} onChange={event => changeSurface('wallMode', event.target.value)}>{Object.entries(wallModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>}
    <div className="section-heading furniture-heading"><span className="step">02</span><div><h2>家具・家電を追加</h2></div></div>
    <div className="catalog-tabs" role="tablist">{categories.map(c => <button key={c} role="tab" aria-selected={category === c} className={category === c ? 'catalog-tab active' : 'catalog-tab'} onClick={() => setCategory(c)}>{c}</button>)}</div>
    <div className="catalog">{visible.map(c => {
        const Icon = furnitureIcons[c.type] || Box;
        return <button key={c.type} disabled={!editable || !canAdd} className="catalog-item" onClick={() => addItem(c)}><span className="catalog-icon"><Icon size={19} /></span><span className="catalog-name">{c.name}</span><span className="add">＋</span></button>;
      })}</div>
    {!canAdd && <p className="sharing-limit" role="status">家具は200点まで配置できます。</p>}
    {children}
    <section className="placed-furniture" role="region" aria-labelledby="placed-furniture-title">
      <div className="section-heading"><span className="step">03</span><div><h2 id="placed-furniture-title">配置中の家具</h2></div></div>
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

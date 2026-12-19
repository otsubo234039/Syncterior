
import React, { useRef, useState } from 'react';
import {
  AirVent, AlarmClock, AppWindow, Armchair, BedDouble, BookOpen, Box,
  BrickWall, Brush, ChevronLeft, ChevronRight, DoorOpen, Droplets, Fan, Flower2, Frame, HardDrive,
  Keyboard, Lamp, LampDesk, Laptop, Library, Microwave, Monitor, Plug,
  RectangleHorizontal, RectangleVertical, Refrigerator, Rows2, Sofa,
  Speaker, Square, SquareStack, Trash2, Tv, WashingMachine
} from 'lucide-react';
import { furnitureRoomNames } from '../utils/drawing-annotations';
import { catalog, categories } from '../data/catalog';
import { SurfaceControls } from './surface-controls';
import { plans } from '../data/plans';

const furnitureIcons = {
  sofa: Sofa,
  bed: BedDouble,
  table: Box,
  desk: Monitor,
  shelf: Library,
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
  plan,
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
  catalogOnly = false,
  surfaces,
  changeSurface,
  textureImport,
  surfaceImageError,
  surfaceRooms = [],
  changeRoomSurface,
  collapsible = false,
  collapsed = false,
  onToggleCollapse,
  children,
  mobileSurfaceOrder = false,
}) {
  const [category, setCategory] = useState(categories[0]);

  const tabDrag = useRef(null);
  const suppressTabClick = useRef(false);

  const visible = catalog.filter(c => c.category === category);

  const startTabDrag = event => {
    if (!catalogOnly || (event.pointerType === 'mouse' && event.button !== 0)) return;

    tabDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScroll: event.currentTarget.scrollLeft,
      moved: false
    };
  };

  const moveTabDrag = event => {
    const drag = tabDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const distance = event.clientX - drag.startX;

    if (!drag.moved && Math.abs(distance) < 6) return;

    if (!drag.moved) {
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    event.currentTarget.scrollLeft = drag.startScroll - distance;
  };

  const endTabDrag = () => {
    if (!tabDrag.current) return;

    if (tabDrag.current.moved) {
      suppressTabClick.current = true;
      setTimeout(() => {
        suppressTabClick.current = false;
      }, 0);
    }

    tabDrag.current = null;
  };

  const content = <>
      {changePlan && (
        <label className="planner-plan-select">
          間取り
          <select
            aria-label="間取り"
            value={planKey}
            disabled={!editable}
            onChange={event => {
              void changePlan(event.target.value);
            }}
          >
            {planKey === 'custom' && (
              <option value="custom">図面からの間取り</option>
            )}

            {Object.entries(plans).map(([key, value]) => (
              <option key={key} value={key}>
                {value.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <SurfaceControls surfaces={surfaces} changeSurface={changeSurface} surfaceRooms={surfaceRooms} changeRoomSurface={changeRoomSurface}
        textureImport={textureImport} surfaceImageError={surfaceImageError} editable={editable} mobileSurfaceOrder={mobileSurfaceOrder} />

      <div className="section-heading furniture-heading">
        <span className="step">02</span>
        <div>
          <h2>家具・家電を追加</h2>
          {catalogOnly && !custom && <p>選択すると部屋の中央に配置</p>}
        </div>
      </div>

      <div
        className="catalog-tabs"
        role="tablist"
        onPointerDown={startTabDrag}
        onPointerMove={moveTabDrag}
        onPointerUp={endTabDrag}
        onPointerCancel={endTabDrag}
        onClickCapture={event => {
          if (!suppressTabClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressTabClick.current = false;
        }}
      >
        {categories.map(c => (
          <button
            key={c}
            role="tab"
            aria-selected={category === c}
            className={category === c ? 'catalog-tab active' : 'catalog-tab'}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="catalog">
        {visible.map(c => {
          const Icon = furnitureIcons[c.type] || Box;
          const restrictedWallItem =
            catalogOnly && c.wallBacked && !custom && !wallConvertible;

          return (
            <button
              key={c.type}
              disabled={!editable || !canAdd || restrictedWallItem}
              title={
                restrictedWallItem
                  ? '壁の家具は図面モードの間取りでのみ配置できます'
                  : undefined
              }
              className="catalog-item"
              onClick={() => addItem(c)}
            >
              <span className="catalog-icon">
                <Icon size={19} />
              </span>
              <span className="catalog-name">{c.name}</span>
              <span className="add">＋</span>
            </button>
          );
        })}
      </div>

      {catalogOnly && wallConvertible && (
        <p className="sharing-limit">
          仕切り壁などの壁の家具を置くと、間取りが図面データに変換され共有は利用できなくなります。
        </p>
      )}

      {!canAdd && (
        <p className="sharing-limit" role="status">
          家具は200点まで配置できます。
        </p>
      )}

      {!catalogOnly && (
        <>
          {children}

          <section
            className="placed-furniture"
            role="region"
            aria-labelledby="placed-furniture-title"
          >
            <div className="section-heading">
              <span className="step">03</span>
              <div>
                <h2 id="placed-furniture-title">配置中の家具</h2>
              </div>
            </div>

            {items.length ? (
              <ul className="placed-furniture-list">
                {items.map((item, index) => {
                  const roomNames = furnitureRoomNames(item, plan);

                  return (
                    <li key={item.id}>
                      <div
                        className={`placed-furniture-card${
                          selected === item.id ? ' selected' : ''
                        }`}
                      >
                        <button
                          type="button"
                          className="placed-furniture-select"
                          aria-pressed={selected === item.id}
                          aria-label={`${item.name}を選択 (${index + 1})`}
                          onClick={() => setSelected(item.id)}
                        >
                          <span className="placed-furniture-label">
                            <span className="placed-furniture-name">
                              {item.name}
                            </span>
                            {roomNames.length > 0 && (
                              <small className="placed-furniture-room">
                                {roomNames.join('・')}
                              </small>
                            )}
                          </span>

                          <small className="placed-furniture-size">
                            {item.w.toFixed(2)} × {item.d.toFixed(2)} ×{' '}
                            {item.h.toFixed(2)} m
                          </small>
                        </button>

                        <button
                          type="button"
                          className="placed-furniture-delete"
                          aria-label={`${item.name}を削除 (${index + 1})`}
                          onClick={() => removeItem(item.id)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="placed-furniture-empty">
                配置している家具はありません。
              </p>
            )}
          </section>
        </>
      )}
  </>;
  return <aside className={`sidebar${catalogOnly ? ' catalog-only' : ''}${collapsible && collapsed ? ' is-collapsed' : ''}`}>
    {collapsible && <button type="button" className="panel-collapse-toggle sidebar-panel-toggle"
      aria-label={collapsed ? 'サイドバーを開く' : 'サイドバーを閉じる'}
      aria-expanded={!collapsed} aria-controls="planner-sidebar-content"
      onClick={onToggleCollapse}>
      {collapsed ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
    </button>}
    {collapsible
      ? <div id="planner-sidebar-content" className="sidebar-content" aria-hidden={collapsed}>{content}</div>
      : content}
  </aside>;
}

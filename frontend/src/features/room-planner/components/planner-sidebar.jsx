
import React, { useRef, useState } from 'react';
import {
  AirVent, AlarmClock, AppWindow, Armchair, BedDouble, BookOpen, Box,
  BrickWall, Brush, DoorOpen, Droplets, Fan, Flower2, Frame, HardDrive,
  Keyboard, Lamp, LampDesk, Laptop, Microwave, Monitor, Plug,
  RectangleHorizontal, RectangleVertical, Refrigerator, Rows2, Sofa,
  Speaker, Square, SquareStack, Trash2, Tv, WashingMachine
} from 'lucide-react';
import { furnitureRoomNames } from '../utils/drawing-annotations';
import { catalog, categories } from '../data/catalog';
import {
  roomFloorPreset,
  roomWallPreset,
  selectableFloorPresets,
  surfacePresets,
  wallModes
} from '../data/surfaces';
import { plans } from '../data/plans';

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
  surfaceRooms = [],
  changeRoomSurface,
  children,
  mobileSurfaceOrder = false,
}) {
  const [category, setCategory] = useState(categories[0]);
  const [surfaceTarget, setSurfaceTarget] = useState('');

  const targetRoom = changeRoomSurface
    ? surfaceRooms.find(room => room.id === surfaceTarget)
    : undefined;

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

  return (
    <aside className={`sidebar${catalogOnly ? ' catalog-only' : ''}`}>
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

            {surfaces && (
        <div
          className="surface-controls"
          role="group"
          aria-label="床・壁のテクスチャ"
        >
          <div className="section-heading">
            <span className="step">01</span>
            <div>
              <h2>床・壁のテクスチャ</h2>
            </div>
          </div>

          {/* 適用先 */}
          {changeRoomSurface && surfaceRooms.length > 0 && (
            <label className="surface-target">
              適用先
              <select
                disabled={!editable}
                value={targetRoom ? targetRoom.id : ''}
                onChange={event => setSurfaceTarget(event.target.value)}
              >
                <option value="">全体</option>
                {surfaceRooms.map(room => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* スマホ版では床・壁より前に表示 */}
          {mobileSurfaceOrder && (
            <label>
              壁の表示
              <select
                disabled={!editable}
                value={surfaces.wallMode}
                onChange={event =>
                  changeSurface('wallMode', event.target.value)
                }
              >
                {Object.entries(wallModes).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {targetRoom ? (
            <>
              <label>
                床
                <select
                  disabled={!editable}
                  value={roomFloorPreset(surfaces, targetRoom.id) ?? ''}
                  onChange={event =>
                    changeRoomSurface(targetRoom.id, 'floor', event.target.value)
                  }
                >
                  <option value="">全体と同じ</option>
                  {selectableFloorPresets.map(key => (
                    <option key={key} value={key}>
                      {surfacePresets.floor[key].name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                壁
                <select
                  disabled={!editable}
                  value={roomWallPreset(surfaces, targetRoom.id) ?? ''}
                  onChange={event =>
                    changeRoomSurface(targetRoom.id, 'wall', event.target.value)
                  }
                >
                  <option value="">全体と同じ</option>
                  {Object.entries(surfacePresets.wall).map(([key, preset]) => (
                    <option key={key} value={key}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </label>

              <p className="surface-note">
                壁は、この部屋に面した側だけに適用されます。
              </p>
            </>
          ) : (
            <>
              <label>
                床
                <select
                  disabled={!editable}
                  value={surfaces.floor}
                  onChange={event =>
                    changeSurface('floor', event.target.value)
                  }
                >
                  {Object.entries(surfacePresets.floor)
                    .filter(([key]) => key !== 'wood' && key !== 'stone')
                    .map(([key, preset]) => (
                      <option key={key} value={key}>
                        {preset.name}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                壁
                <select
                  disabled={!editable}
                  value={surfaces.wall}
                  onChange={event =>
                    changeSurface('wall', event.target.value)
                  }
                >
                  {Object.entries(surfacePresets.wall).map(([key, preset]) => (
                    <option key={key} value={key}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {/* PC版では床・壁の後ろに表示 */}
          {!mobileSurfaceOrder && (
            <label>
              壁の表示
              <select
                disabled={!editable}
                value={surfaces.wallMode}
                onChange={event =>
                  changeSurface('wallMode', event.target.value)
                }
              >
                {Object.entries(wallModes).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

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
    </aside>
  );
}

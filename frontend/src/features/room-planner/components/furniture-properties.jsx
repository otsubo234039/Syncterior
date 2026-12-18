import React from 'react';
import { Copy, RotateCw } from 'lucide-react';
import { furnitureRoomNames } from '../utils/drawing-annotations';
import { outletVariants } from '../data/catalog';
import { mountHeight } from '../utils/furniture';
import { furnitureSupport, hasFurnitureFlag, surfaceItems } from '../utils/floor-plan-furniture';

function DimensionInput({ active, dimension, label, update, disabled }) {
  const [draft, setDraft] = React.useState(active[dimension].toFixed(2));
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setDraft(active[dimension].toFixed(2));
  }, [active.id, active[dimension], focused]);

  return <input aria-label={`家具の${label}`} type="number" min=".02" max="20" step=".01"
    value={draft} disabled={disabled} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onChange={event => {
      const value = event.target.value;
      setDraft(value);
      if (value !== '' && Number.isFinite(Number(value))) update(active.id, { [dimension]: Number(value) });
    }} />;
}

export function FurnitureProperties({
  active,
  items = [],
  plan,
  rotate,
  duplicateSelected,
  canDuplicate = true,
  update,
  beginColorChange,
  finishColorChange,
  editable = true,
  canResize = true
}) {
  const roomNames = furnitureRoomNames(active, plan);
  const showColor = active && (!active.wallBacked || ['door', 'glassdoor'].includes(active.type));
  // 開口（扉・窓）は図面が正本。幅・高さ・取付高さの変更は図面の開口へ反映される。
  if (active?.opening) {
    return <div className="properties">
      <div className="property-title"><div><h3>{active.name}</h3>{roomNames.length > 0 && <p className="property-room-name">部屋：{roomNames.join('・')}</p>}</div></div>
      <fieldset className="property-grid" disabled={!editable} aria-label="開口のプロパティ">
        <label>幅 (W)<div className="value-box"><DimensionInput active={active} dimension="w"
            label="幅 (W)" update={update} disabled={!canResize} /><small>m</small></div></label>
        <label>高さ (H)<div className="value-box"><DimensionInput active={active} dimension="h"
            label="高さ (H)" update={update} disabled={!canResize} /><small>m</small></div></label>
        {active.type !== 'door' && active.type !== 'glassdoor' && <label>取付高さ<div className="value-box"><input type="number" step=".05" min="0.05"
            value={mountHeight(active).toFixed(2)} disabled={!canResize}
            onChange={e => update(active.id, { mountY: Math.max(.05, Number(e.target.value)) })} /><small>m</small></div></label>}
        {['door', 'glassdoor'].includes(active.type) && <label>開閉<div className="value-box"><input type="checkbox" aria-label={`${active.name}の開閉`}
            checked={active.open === true} disabled={!canResize}
            onChange={e => update(active.id, { open: e.target.checked })} /></div></label>}
        {['door', 'glassdoor'].includes(active.type) && <label>色<div className="value-box color-box"><input aria-label={`${active.name}の色`} type="color" value={active.color ?? '#7a5c3d'} disabled={!canResize} onChange={e => update(active.id, { color: e.target.value })} /><span>{(active.color ?? '#7a5c3d').toUpperCase()}</span></div></label>}
      </fieldset>
      <p className="property-note">図面の開口に連動しています。{canResize ? '幅・高さ・取付高さを変更すると壁の開口も更新されます。' : 'サイズ変更は個人編集で利用できます。'}</p>
      {!canResize && <p className="property-note">家具のサイズ変更は個人編集で利用できます。共有中は変更できません。</p>}
    </div>;
  }
  const dimensions = [['w', '幅 (W)'], ['d', '奥行 (D)'], ['h', '高さ (H)']];
  const support = hasFurnitureFlag(active, 'tabletop')
    ? furnitureSupport(active, surfaceItems(items)) : null;
  return <div className="properties">
      <div className="property-title"><div><h3>{active ? active.name : '家具を選択してください'}</h3>{active && roomNames.length > 0 && <p className="property-room-name">部屋：{roomNames.join('・')}</p>}</div>{active && <button className="rotate-btn" disabled={!editable} onClick={rotate}><RotateCw size={15} /> 90° 回転</button>}</div>
      {active && <button className="rotate-btn" disabled={!editable || !canDuplicate} onClick={duplicateSelected}><Copy size={15} /> 家具を複製</button>}
      {active ? <fieldset className="property-grid" disabled={!editable} aria-label="家具のプロパティ">
        {dimensions.map(([key, label]) => <label key={key}>{label}<div className="value-box">{active.wallBacked ? <>{active[key].toFixed(2)} <small>m</small></> : <><DimensionInput active={active} dimension={key}
            label={label} update={update} disabled={!canResize} /><small>m</small></>}</div></label>)}
        <label>左右位置 (X)<div className="value-box"><input type="number" step=".1" value={active.x.toFixed(1)} onChange={e => update(active.id, {
            x: Math.max(-plan.w / 2, Math.min(plan.w / 2, Number(e.target.value)))
          })} /><small>m</small></div></label>
        <label>前後位置 (Z)<div className="value-box"><input type="number" step=".1" value={active.z.toFixed(1)} onChange={e => update(active.id, {
            z: Math.max(-plan.d / 2, Math.min(plan.d / 2, Number(e.target.value)))
          })} /><small>m</small></div></label>
        {active.wallMount && !['door', 'glassdoor'].includes(active.type) && <label>取付高さ<div className="value-box"><input type="number" step=".05" min="0.2" max={plan.h - .1} value={mountHeight(active).toFixed(2)} onChange={e => update(active.id, {
            mountY: Math.max(.2, Math.min(plan.h - .1, Number(e.target.value)))
          })} /><small>m</small></div></label>}
        {active.type === 'outlet' && <label>種類<div className="value-box"><select aria-label="コンセントの種類"
            value={active.variant ?? '2'}
            onChange={e => update(active.id, { variant: e.target.value })}>{outletVariants.map(option =>
              <option key={option.id} value={option.id}>{option.label}</option>)}</select></div></label>}
        {['door', 'glassdoor'].includes(active.type) && <label>開閉<div className="value-box"><input type="checkbox"
            aria-label={`${active.name}の開閉`} checked={active.open === true} disabled={!canResize}
            onChange={e => update(active.id, { open: e.target.checked })} /></div></label>}
        {support?.shelfTiers > 0 && <label>段<div className="value-box"><select aria-label="棚の段"
            value={support.tierIndex != null ? String(support.tierIndex) : 'top'}
            onChange={e => update(active.id, { shelfLevel: e.target.value === 'top' ? -1 : Number(e.target.value) })}>
            <option value="top">天板</option>
            {Array.from({ length: support.shelfTiers }, (_, i) => <option key={i} value={i}>{i + 1}段目</option>)}
          </select></div></label>}
        {showColor && <label>{active.type === 'model' ? '色味（白で元の色）' : '色'}<div className="value-box color-box"><input aria-label="家具の色" type="color" value={active.color ?? '#7a5c3d'} onFocus={() => beginColorChange(active.id)} onBlur={finishColorChange} onChange={e => update(active.id, {
            color: e.target.value
          })} /><span>{(active.color ?? '#7a5c3d').toUpperCase()}</span></div></label>}
      </fieldset> : <div className="empty-property">カタログから追加するか、画面内の家具を選択してください。</div>}
      {active && support && <p className="property-note">設置面：{support.name}の{support.tierIndex != null ? `${support.tierIndex + 1}段目` : '天板'}（はみ出すと床に戻ります）</p>}
      {active && !canResize && <p className="property-note">家具のサイズ変更は個人編集で利用できます。共有中は変更できません。</p>}
    </div>;
}

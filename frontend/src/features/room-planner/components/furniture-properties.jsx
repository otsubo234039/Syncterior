import React from 'react';
import { RotateCw } from 'lucide-react';
import { mountHeight } from '../utils/furniture';
export function FurnitureProperties({
  active,
  plan,
  rotate,
  update,
  editable = true
}) {
  return <div className="properties">
      <div className="property-title"><div><h3>{active ? active.name : '家具を選択してください'}</h3></div>{active && <button className="rotate-btn" disabled={!editable} onClick={rotate}><RotateCw size={15} /> 90° 回転</button>}</div>
      {active ? <fieldset className="property-grid" disabled={!editable} aria-label="家具のプロパティ">
        {[['w', '幅 (W)', 10], ['d', '奥行 (D)', 10], ['h', '高さ (H)', plan.h]].map(([key, label, max]) => <label key={key}>{label}<div className="value-box">{active.wallBacked ? <>{active[key].toFixed(2)} <small>m</small></> : <><input type="number" step=".05" min=".02" max={max} value={Number(active[key].toFixed(2))} onChange={e => {
              if (e.target.value === '') return;
              const value = Number(e.target.value);
              if (Number.isFinite(value)) update(active.id, { [key]: Math.min(max, Math.max(.02, value)) });
            }} /><small>m</small></>}</div></label>)}
        <label>左右位置 (X)<div className="value-box"><input type="number" step=".1" value={active.x.toFixed(1)} onChange={e => update(active.id, {
            x: Math.max(-plan.w / 2, Math.min(plan.w / 2, Number(e.target.value)))
          })} /><small>m</small></div></label>
        <label>前後位置 (Z)<div className="value-box"><input type="number" step=".1" value={active.z.toFixed(1)} onChange={e => update(active.id, {
            z: Math.max(-plan.d / 2, Math.min(plan.d / 2, Number(e.target.value)))
          })} /><small>m</small></div></label>
        {active.wallMount && <label>取付高さ<div className="value-box"><input type="number" step=".05" min="0.2" max={plan.h - .1} value={mountHeight(active).toFixed(2)} onChange={e => update(active.id, {
            mountY: Math.max(.2, Math.min(plan.h - .1, Number(e.target.value)))
          })} /><small>m</small></div></label>}
        {!active.wallBacked && <label>{active.type === 'model' ? '色味（白で元の色）' : '色'}<div className="value-box color-box"><input aria-label="家具の色" type="color" value={active.color} onChange={e => update(active.id, {
            color: e.target.value
          })} /><span>{active.color.toUpperCase()}</span></div></label>}
      </fieldset> : <div className="empty-property">カタログから追加するか、画面内の家具を選択してください。</div>}
    </div>;
}

import React, { useId } from 'react';
import { RotateCcw } from 'lucide-react';
import { walkingHeightLimits } from '../utils/first-person';
import './first-person-height.css';

export function FirstPersonHeight({ id: panelId, plan, height, defaultHeight, onChange, disabled, error }) {
  const id = useId(), { min, max } = walkingHeightLimits(plan);
  return <div id={panelId} className="first-person-height" role="group" aria-label="一人称の目線調整">
    <div className="first-person-height-heading">
      <label htmlFor={id}>目の高さ</label><output htmlFor={id}>{height.toFixed(2)} m</output>
      <button type="button" aria-label="目の高さを戻す" title="目の高さを戻す" disabled={disabled || height === defaultHeight}
        onClick={() => onChange(defaultHeight)}><RotateCcw size={15} aria-hidden="true" /></button>
    </div>
    <input id={id} type="range" min={min} max={max} step="0.01" value={height} disabled={disabled}
      aria-valuetext={`${height.toFixed(2)}メートル`} onChange={event => onChange(event.target.valueAsNumber)} />
    {error && <p role="status">{error}</p>}
  </div>;
}

import React, { useId, useState } from 'react';
import { calibrateFloorPlan, calibrateFloorPlanByPolygon, calibrationInputError } from '../utils/floor-plan-calibration';

export function DrawingCalibration({ plan, points, byArea, onMethod, onReset, onApply, onCancel, candidates, onSelect }) {
  const id = useId();
  const [length, setLength] = useState('');
  const [tatami, setTatami] = useState('');
  const [areaPerTatami, setAreaPerTatami] = useState('1.62');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  return <div className="drawing-annotation-tools" role="region" aria-label="図面全体のサイズ補正">
    <label htmlFor={`${id}-method`}>補正の方法</label>
    <select id={`${id}-method`} value={byArea ? 'tatami' : 'length'} onChange={event => {
      onMethod(event.target.value === 'tatami'); setError(''); setMessage('');
    }}><option value="length">2点間の実測値</option><option value="tatami">部屋の帖数（概算）</option></select>
    <p>{byArea ? '部屋の輪郭を3〜64点で囲むか、登録した部屋・部屋候補を選んでください。白い点で輪郭を調整できます。' : '実測した区間の2点を図面上で指定してください。白い点はドラッグ・矢印キーで調整できます。'}</p>
    {byArea && <>
      <label htmlFor={`${id}-room`}>補正に使う部屋</label>
      <select id={`${id}-room`} value="" onChange={event => {
        const entries = [...(plan.annotations?.rooms ?? []), ...candidates.candidates];
        const target = entries.find(entry => entry.id === event.target.value);
        if (target) { onSelect(target); setError(''); setMessage(''); }
      }}><option value="">部屋を選択</option>
        {(plan.annotations?.rooms ?? []).map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
        {candidates.candidates.map((room, index) => <option key={room.id} value={room.id}>部屋候補{index + 1}</option>)}
      </select>
      <p role="status">{candidates.message}</p>
    </>}
    <button type="button" className="sharing-text-button" onClick={() => { onReset(); setError(''); setMessage(''); }}>補正の点を選び直す</button>
    <form onSubmit={event => {
      event.preventDefault();
      const normalized = points.map(([x, z]) => [x / plan.w, z / plan.d]);
      const inputError = calibrationInputError(plan, normalized, { byArea, byPolygon: byArea,
        length: Number(length), tatami: Number(tatami), areaPerTatami: Number(areaPerTatami) });
      if (inputError) { setError(inputError); setMessage(''); return; }
      const next = byArea ? calibrateFloorPlanByPolygon(plan, normalized, Number(tatami), Number(areaPerTatami))
        : calibrateFloorPlan(plan, normalized, Number(length));
      if (!next) { setError('補正後の寸法が対応範囲外です。'); setMessage(''); return; }
      if (next === plan) { setError(''); setMessage('指定したサイズに一致しています。'); return; }
      if (!onApply(next)) { setError('家具が新しい床や壁に収まりません。家具を移動・削除してから補正してください。'); setMessage(''); return; }
      setError(''); setMessage('図面全体のサイズを補正しました。');
    }}>
      {byArea ? <>
        <label>選択した部屋の帖数<input type="number" min="0" step="any" required value={tatami} onChange={event => setTatami(event.target.value)} /></label>
        <label>1帖の面積 (m²)<input type="number" min="0" step="any" required value={areaPerTatami} onChange={event => setAreaPerTatami(event.target.value)} /></label>
        <p>1帖＝1.62m²が目安です。地域差や壁心・内法の違い、表記の丸めがある概算です。輪郭は壁の中心を目安に確認してください。</p>
      </> : <label>実測した長さ (m)<input type="number" min=".02" step="any" required value={length} onChange={event => setLength(event.target.value)} /></label>}
      <button className="sharing-button" type="submit">図面全体に補正を適用</button>
    </form>
    <p>幅・奥行き1〜100m、壁厚0.05〜1mの範囲で補正します。高さと通常家具の寸法・位置は維持します。元に戻す・やり直すで補正も取り消せます。</p>
    {error && <p role="alert" className="floor-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <button type="button" className="sharing-text-button" onClick={onCancel}>サイズ補正を終了</button>
  </div>;
}

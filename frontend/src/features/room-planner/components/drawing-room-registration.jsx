import React from 'react';
import { ROOM_NAME_MAX_LENGTH } from '../utils/floor-plan';
import { isRoomOutline } from '../utils/drawing-annotations';
import { sameSketch } from '../utils/drawing-edit-history';
import { roomNamesInOutline } from '../utils/room-name-candidates';

export function DrawingRoomRegistration({ plan, image, sketch, name, focusNameRequest, onName, candidates, ocr, onOcrCancel, manual, snap, onSnap, onSelect, onUseCandidates, onReset, onSubmit, onCancel }) {
  const roomNameInput = React.useRef(null);
  const focusNameAfterUpdate = React.useRef(false);
  const previousFocusRequest = React.useRef(focusNameRequest);
  const selected = candidates.candidates.find(candidate => sameSketch(candidate.points, sketch));
  const names = roomNamesInOutline(ocr.words, sketch, plan).filter(suggestion => suggestion.length <= ROOM_NAME_MAX_LENGTH);
  React.useLayoutEffect(() => {
    const candidateSelected = focusNameRequest !== previousFocusRequest.current;
    previousFocusRequest.current = focusNameRequest;
    if (!focusNameAfterUpdate.current && !candidateSelected) return;
    focusNameAfterUpdate.current = false;
    const input = roomNameInput.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [focusNameRequest, name]);
  const chooseSuggestion = suggestion => {
    focusNameAfterUpdate.current = name !== suggestion;
    onName(suggestion);
    if (name === suggestion) {
      const input = roomNameInput.current;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    }
  };
  return <form className="drawing-room-registration" aria-label="部屋の登録" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
    <fieldset><legend>部屋の輪郭</legend>
      <label>部屋候補<select value={selected?.id ?? ''} aria-busy={candidates.busy} disabled={candidates.busy || !candidates.candidates.length} onChange={event => {
        const candidate = candidates.candidates.find(candidate => candidate.id === event.target.value);
        if (candidate) onSelect(candidate);
      }}><option value="">{sketch.length ? '編集中の輪郭' : '候補を選択'}</option>{candidates.candidates.map((candidate,index) =>
        <option key={candidate.id} value={candidate.id}>候補{index + 1}：{candidate.area.toFixed(2)} m²</option>)}</select></label>
      <div className="floor-toolbar">
        <button type="button" className="sharing-text-button" onClick={candidates.detect}>候補を再検出</button>
        {(candidates.busy || candidates.candidates.length > 0) && <button type="button" className="sharing-text-button" onClick={candidates.cancel}>部屋候補を閉じる</button>}
        <button type="button" className="sharing-text-button" onClick={onReset}>輪郭を描き直す</button>
        {manual && candidates.candidates.length > 0 && <button type="button" className="sharing-text-button" onClick={onUseCandidates}>候補から選ぶ</button>}
      </div>
      {(candidates.busy || !candidates.candidates.length) && candidates.message && <p role="status" aria-live="polite">{candidates.message}</p>}
      <label className="drawing-room-snap"><input type="checkbox" checked={snap} onChange={event => onSnap(event.target.checked)} /><span>輪郭の点を壁に合わせる</span></label>
      <small>壁の中心線・端・交点に吸着します。矢印キーでは細かく調整できます。</small>
      {sketch.length > 0 && <output aria-label="部屋の頂点数">{sketch.length}点</output>}
      {sketch.length >= 3 && !isRoomOutline(plan, sketch) && <p role="status">辺の交差や点の間隔を確認してください。</p>}
    </fieldset>
    <fieldset><legend>部屋名</legend>
      <label>部屋名<input ref={roomNameInput} value={name} onChange={event => onName(event.target.value)} maxLength={ROOM_NAME_MAX_LENGTH} required aria-busy={ocr.busy && !names.length} placeholder={ocr.busy && !names.length ? '読み取り中…' : ''} /></label>
      <small>10文字以内</small>
      {image?.pixels && <div className="room-name-suggestions" role="group" aria-label="部屋名候補" aria-live="polite" aria-busy={ocr.busy && !names.length}>
        {names.length > 0 ? <><span>候補</span>{names.map(suggestion => <button key={suggestion} type="button" className="sharing-button"
          aria-label={`部屋名候補「${suggestion}」を入力`} onClick={() => chooseSuggestion(suggestion)}>{suggestion}</button>)}</>
          : <span role="status">{ocr.busy ? '候補を準備中…' : ocr.message || (sketch.length >= 3 && ocr.phase === 'ready' ? '候補がありません。' : '')}</span>}
        {ocr.busy && <button type="button" className="sharing-text-button" aria-label="部屋名の読み取りを中止" onClick={onOcrCancel}>中止</button>}
      </div>}
    </fieldset>
    <div className="floor-toolbar">
      <button type="submit" className="sharing-button primary" disabled={!name.trim() || !isRoomOutline(plan, sketch)}>この部屋を登録</button>
      <button type="button" className="sharing-text-button" onClick={onCancel}>登録をやめる</button>
    </div>
  </form>;
}

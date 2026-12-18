import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDrawingRoomCandidates } from '../hooks/use-drawing-room-candidates';
import { DrawingRoomRegistration } from './drawing-room-registration';
import { withoutSketchEdits, recordDrawingEdit, sameSketch } from '../utils/drawing-edit-history';
import { CameraPanButtons } from './camera-pan-buttons';
import { PlanGrid } from './plan-grid';
import { planGridStep } from '../utils/plan-grid';
import { editFloorPlan } from '../utils/floor-plan-edit';
import { ROOM_NAME_MAX_LENGTH, polygonArea, wallLength } from '../utils/floor-plan';
import { uid } from '../utils/furniture';
import { initialDrawingView, moveDrawingView, zoomDrawingView } from '../utils/drawing-view';
import { drawingDistance, isRoomOutline, isDrawingPoint } from '../utils/drawing-annotations';
import { snapRoomOutlinePoint } from '../utils/room-outline-snap';
import { DrawingAnnotations } from './drawing-annotations';
import { DrawingCalibration } from './drawing-calibration';

// 点が多角形の内側にあるか（境界上は外側扱い）。
function pointInPolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function FloorPlanEditor({ plan, image, cancelEdit, imageImporting = false, ocr, onApply, onChange, onPreview, onMetadataChange, metadataDraft, inlineNotice = false, workspaceNotice = null }) {
  const drawing = useRef(null), drag = useRef(null), metadata = useRef(null);
  const [draft, setDraft] = useState(plan);
  const current = useRef(draft); current.current = draft;
  const [mode, setMode] = useState('select'), [selected, setSelected] = useState(null);
  const [calibrating, setCalibrating] = useState(false);
  const roomCandidates = useDrawingRoomCandidates(draft, mode === 'room');
  const modeRef = useRef(mode); modeRef.current = mode;
  const [pending, setPending] = useState(null), [error, setError] = useState('');
  const [opacity, setOpacity] = useState(.6), [showImage, setShowImage] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [view, setView] = useState(initialDrawingView);
  const viewRef = useRef(view); viewRef.current = view;
  const pan = useRef(null);
  const [panDirection, setPanDirection] = useState(null);
  const stopPanButtons = useCallback(() => setPanDirection(null), []);
  const moveView = useCallback((direction, amount = .06) => {
    if (drag.current || pan.current) return;
    const delta = { forward: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }[direction];
    setView(previous => moveDrawingView(previous, previous.x + delta[0] * amount / previous.zoom, previous.y + delta[1] * amount / previous.zoom));
  }, []);
  const startPanButtons = useCallback((direction, holding) => {
    moveView(direction); setPanDirection(holding ? direction : null);
  }, [moveView]);
  useEffect(() => {
    if (!panDirection) return;
    let frame, start, last;
    const tick = time => {
      start ??= time; last ??= time;
      if (time - start > 300) moveView(panDirection, Math.min(time - last, 50) * .0004);
      last = time; frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [panDirection, moveView]);
  const finishPan = () => {
    const active = pan.current; pan.current = null;
    if (active?.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
  };
  const zoom = (value, anchor) => {
    if (drag.current || pan.current) return;
    setView(previous => zoomDrawingView(previous, value, anchor));
  };
  useEffect(() => {
    const svg = drawing.current;
    const wheel = event => {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const box = svg.viewBox.baseVal;
      zoom(viewRef.current.zoom * (event.deltaY < 0 ? 1.2 : 1 / 1.2),
        [Math.max(0, Math.min(1, (point.x - box.x) / box.width)), Math.max(0, Math.min(1, (point.y - box.y) / box.height))]);
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  }, []);
  const [annotationVisibility, setAnnotationVisibility] = useState({ names: true, areas: true, dimensions: true });
  const [sketch, setSketch] = useState([]), [roomName, setRoomName] = useState(''), [roomNameFocusRequest, setRoomNameFocusRequest] = useState(0);
  const sketchRef = useRef(sketch); sketchRef.current = sketch;
  const [roomSnap, setRoomSnap] = useState(true), [snapPreview, setSnapPreview] = useState(null);
  useEffect(() => setSnapPreview(null), [mode, view, roomSnap]);
  const [roomManual, setRoomManual] = useState(false);
  const [nameRequest, setNameRequest] = useState(0);
  const manualRef = useRef(roomManual); manualRef.current = roomManual;
  const ocrScope = mode === 'room' && !calibrating && image?.pixels && isRoomOutline(draft, sketch)
    ? JSON.stringify(sketch.map(([x,y]) => [x / draft.w,y / draft.d])) : '';
  useEffect(() => {
    if (imageImporting) return;
    if (!ocrScope) { ocr.select(null); return; }
    const read = () => ocr.select(JSON.parse(ocrScope));
    const timer = roomManual ? setTimeout(read, 400) : null;
    if (!roomManual) read();
    return () => clearTimeout(timer);
  }, [ocrScope, image, mode, nameRequest, imageImporting]);
  const [annotationFont, setAnnotationFont] = useState(.2);
  useEffect(() => {
    const node = drawing.current;
    if (!node) return;
    const updateFont = () => {
      const matrix = node.getScreenCTM();
      if (matrix?.a > 0) setAnnotationFont(12 / matrix.a);
    };
    updateFont();
    const observer = new ResizeObserver(updateFont);
    observer.observe(node); return () => observer.disconnect();
  }, [draft.w, draft.d, view.zoom]);
  const [history, setHistory] = useState([]), [future, setFuture] = useState([]);
  const replaceDraft = (next, transient = false) => {
    if (onChange?.(next, { transient }) === false) {
      setError('家具が新しい床や壁に収まりません。家具を移動・削除してから変更してください。');
      return false;
    }
    current.current = next; setDraft(next); return true;
  };
  const snapshot = (plan = current.current, kind = 'plan', points = sketchRef.current, manual = manualRef.current) =>
    ({ plan, kind, points, manual, mode: kind === 'sketch' ? modeRef.current : null });
  const replaceSketch = (points, manual = manualRef.current) => {
    sketchRef.current = points; manualRef.current = manual; setSketch(points); setRoomManual(manual);
  };
  const discardSketch = () => {
    setSnapPreview(null);
    replaceSketch([], false); setHistory(withoutSketchEdits); setFuture(withoutSketchEdits);
  };
  const changeSketch = (update, { continuous = false, manual = manualRef.current } = {}) => {
    const before = sketchRef.current, points = typeof update === 'function' ? update(before) : update;
    if (!continuous && !sameSketch(before, points)) {
      const entry = snapshot(current.current, 'sketch');
      setHistory(values => recordDrawingEdit(values, entry)); setFuture([]);
    }
    replaceSketch(points, manual);
  };
  const restoreEdit = entry => {
    if (entry.plan !== current.current && !replaceDraft(entry.plan)) return false;
    replaceSketch(entry.points, entry.manual);
    if (entry.kind === 'sketch') {
      setMode(entry.mode);
      if (entry.mode === 'room') setNameRequest(value => value + 1);
    }
    setSelected(null); setPending(null); setError('');
    return true;
  };
  const finishDrag = (cancel = false) => {
    setSnapPreview(null);
    const active = drag.current; drag.current = null;
    if (!active) return;
    if (active.action.type === 'move-sketch-point') {
      if (cancel) replaceSketch(active.sketchBefore, active.manualBefore);
      else if (!sameSketch(sketchRef.current, active.sketchBefore)) {
        const entry = snapshot(active.before, 'sketch', active.sketchBefore, active.manualBefore);
        setHistory(values => recordDrawingEdit(values, entry)); setFuture([]);
      }
    } else if (cancel) { replaceDraft(active.before, true); setError(''); }
    else if (current.current !== active.before) {
      if (!replaceDraft(current.current)) {
        current.current = active.before; setDraft(active.before); onChange?.(active.before, { transient: true });
        if (active.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
        return;
      }
      const entry = snapshot(active.before);
      setHistory(values => recordDrawingEdit(values, entry)); setFuture([]);
    }
    if (active.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
  };
  useEffect(() => {
    if (!cancelEdit) return;
    const cancel = () => finishDrag(true);
    cancelEdit.current = cancel;
    return () => { if (cancelEdit.current === cancel) cancelEdit.current = null; };
  }, [cancelEdit]);
  useEffect(() => {
    const blur = () => { finishDrag(true); finishPan(); };
    const visibility = () => { if (document.hidden) blur(); };
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    return () => { finishDrag(true); finishPan(); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', visibility); };
  }, []);
  const location = (event, clamp = true) => {
    const matrix = drawing.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (![point.x, point.y].every(Number.isFinite)) return null;
    return clamp ? [Math.max(0, Math.min(draft.w, point.x)), Math.max(0, Math.min(draft.d, point.y))] : [point.x, point.y];
  };
  const roomPoint = event => {
    const p = location(event), scale = drawing.current?.getScreenCTM()?.a;
    const snapped = roomSnap && p && scale > 0 ? snapRoomOutlinePoint(current.current, p, 10 / scale, 2 / scale) : null;
    setSnapPreview(snapped);
    return snapped ?? p;
  };
  const change = (action, continuous = false, source = current.current) => {
    if (action.type === 'move-sketch-point') {
      if (!isDrawingPoint(current.current, action.point)) { setError('点は図面の範囲内に置いてください。'); return false; }
      changeSketch(points => points.map((p, index) => index === action.index ? action.point : p), { continuous }); setError(''); return true;
    }
    const before = current.current, next = editFloorPlan(source, action);
    if (!next) {
      setError(['add-room-annotation', 'add-dimension', 'rename-room', 'move-annotation-point'].includes(action.type)
        ? '部屋名・範囲の交差・点の間隔を確認してください。部屋は100室、寸法線は200本まで記録できます。'
        : '交差・重なり・壁や開口の寸法を確認してください。');
      return false;
    }
    setError('');
    if (next !== before) {
      if (!replaceDraft(next, continuous)) return false;
      if (!continuous) {
        const commit = ['add-room-annotation', 'add-dimension'].includes(action.type);
        const entry = snapshot(before, 'plan', commit ? [] : sketchRef.current, commit ? false : manualRef.current);
        setHistory(values => recordDrawingEdit(commit ? withoutSketchEdits(values) : values, entry)); setFuture([]);
      }
    }
    return true;
  };
  const wall = draft.walls.find(w => w.id === selected?.wallId);
  const opening = wall?.openings.find(o => o.id === selected?.openingId);
  const floor = draft.floors.find(f => f.id === selected?.floorId);
  const annotation = draft.annotations?.[selected?.kind]?.find(entry => entry.id === selected.annotationId);
  const measured = drawingDistance(draft, sketch);
  const at = (w, offset) => {
    const length = wallLength(w);
    return w.start.map((value, axis) => value + (w.end[axis] - value) * offset / length);
  };
  // 玄関扉のラベルを部屋の内側へ出すため、壁の法線方向のどちら側が床の内側か調べる。
  const openingLabelSide = (w, o) => {
    const length = wallLength(w);
    if (!Number.isFinite(length) || length <= 0) return -1;
    const ux = (w.end[0] - w.start[0]) / length, uz = (w.end[1] - w.start[1]) / length;
    const c = at(w, o.offset + o.width / 2), probe = .3;
    const inside = p => draft.floors.some(f => pointInPolygon(p, f.points));
    // 開口グループのローカル+yは図面座標で(-uz, ux)方向。
    return inside([c[0] - uz * probe, c[1] + ux * probe]) ? 1 : -1;
  };
  const selectWall = w => {
    if (mode === 'erase') {
      if (change({ type: 'remove-wall', wallId: w.id })) setSelected(null);
    } else setSelected({ wallId: w.id });
  };
  const pickWall = (event, w) => {
    if (event.button !== 0 || drag.current) return;
    event.stopPropagation();
    if (['wall', 'measure', 'room'].includes(mode)) { pickCanvas(event); return; }
    if (mode === 'door' || mode === 'window' || mode === 'entrance' || mode === 'glassdoor') {
      const p = location(event);
      if (!p) return;
      if (!pending || pending.wallId !== w.id) setPending({ wallId: w.id, point: p });
      else if (change({ type: 'add-opening', wallId: w.id, id: uid(), kind: mode, start: pending.point, end: p })) setPending(null);
      return;
    }
    selectWall(w);
    if (mode === 'select') {
      const origin = location(event, false);
      if (!origin) return;
      drag.current = { node: event.currentTarget, pointerId: event.pointerId, before: current.current,
        action: { type: 'move-wall', wallId: w.id }, origin, screen: [event.clientX, event.clientY], moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };
  function pickCanvas(event) {
    if (event.button !== 0) return;
    const p = location(event);
    if (!p) return;
    if (mode === 'wall') {
      if (!pending) setPending({ point: p });
      else if (change({ type: 'add-wall', id: uid(), start: pending.point, end: p })) setPending(null);
    } else if (mode === 'measure') {
      changeSketch(points => points.length >= 2 ? [p] : [...points, p]); setError('');
    } else if (mode === 'room') {
      if (!roomManual && sketchRef.current.length) return;
      if (sketch.length >= 64) { setError('部屋の範囲は64点以内で指定してください。'); return; }
      const point = roomPoint(event);
      if (point) changeSketch(points => [...points, point], { manual: true }); setError('');
    } else if (['door', 'window', 'entrance', 'glassdoor'].includes(mode) && pending) {
      // 始点を置いた後の終点は壁から離れた場所でもよい。選択中の壁へ投影して幅を決める。
      if (change({ type: 'add-opening', wallId: pending.wallId, id: uid(), kind: mode, start: pending.point, end: p })) setPending(null);
    } else if (mode === 'select') setSelected(null);
  }
  const handle = (label, p, action) => <g key={label} role="button" aria-label={label} tabIndex={0} className="floor-edit-handle" transform={`translate(${p[0]} ${p[1]})`}
    onFocus={() => { if (action.floorId) setSelected(value => ({ ...value, floorPoint: action.index })); }}
    onPointerDown={event => {
      if (event.button !== 0 || drag.current) return;
      event.stopPropagation();
      if (action.floorId) setSelected(value => ({ ...value, floorPoint: action.index }));
      drag.current = { node: event.currentTarget, pointerId: event.pointerId, before: current.current, action, sketchBefore: sketchRef.current, manualBefore: manualRef.current };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onKeyDown={event => {
      const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[event.key];
      if (!delta) return;
      event.preventDefault(); event.stopPropagation();
      setSnapPreview(null);
      change({ ...action, point: p.map((value, axis) => value + delta[axis] * (event.shiftKey ? .1 : .01)) });
    }}>
    {/* 微小な円のnon-scaling-strokeは中心以外のヒット判定が欠けるため、丸い線端で直径32pxの操作領域を作る。 */}
    <path d="M0 0h.001" fill="none" stroke="transparent" strokeWidth="32" strokeLinecap="round" vectorEffect="non-scaling-stroke" pointerEvents="stroke" />
    <circle r={Math.max(draft.w, draft.d) * .008 / view.zoom} fill="#fff" stroke="#b85320" strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </g>;
  const commitMetadata = () => {
    if (!metadata.current.checkValidity()) metadata.current.closest('details').open = true;
    if (!metadata.current.reportValidity()) return false;
    const data = new FormData(metadata.current);
    return change({ type: 'update-metadata', name: String(data.get('name')).trim(), height: Number(data.get('height')) });
  };
  // 'full' はツールバーの1行を占めるボタン。2列グリッドで指定の並びにする。
  const modes = [['select', '選択・線や頂点を動かす', 'full'], ['wall', '壁を追加'], ['erase', '扉・線を消す'],
    ['door', '扉を追加'], ['entrance', '玄関扉を追加'], ['glassdoor', 'ガラス引き戸追加'], ['window', '窓を追加'],
    ['measure', '距離を測る', 'full']];
  const activeNotice = error ? { error: true, message: error } : workspaceNotice;
  const selectRoomCandidate = candidate => {
    finishDrag(true); setPending(null); setSelected(null); setError('');
    changeSketch(candidate.points.map(p => [...p]), { manual: false });
    setNameRequest(value => value + 1);
    setRoomNameFocusRequest(value => value + 1);
  };
  return <section className="drawing-editor" aria-label="図面の編集" onKeyDown={event => {
    if (event.key === 'Escape' && (drag.current || pan.current || pending || sketch.length || roomCandidates.busy || roomCandidates.candidates.length || ocr.busy || ocr.words.length)) {
      event.preventDefault(); roomCandidates.cancel();
      if (drag.current) finishDrag(true);
      else { finishPan(); setPending(null); discardSketch(); setError(''); }
    }
  }}>
    <aside className="drawing-tools" aria-label="作図ツール">
    <details className="drawing-metadata-panel"><summary>図面情報：{draft.name} / 壁の高さ {draft.h} m</summary><form ref={metadata} key={`${draft.name}:${draft.h}`} className="drawing-metadata" onChange={onMetadataChange} onSubmit={event => {
      event.preventDefault(); commitMetadata();
    }}>
      <label>図面名<input name="name" defaultValue={metadataDraft?.name ?? draft.name} required maxLength={80} /></label>
      <label>壁の高さ (m)<input name="height" type="number" defaultValue={metadataDraft?.h ?? draft.h} min=".5" max="10" step=".1" required /></label>
      <button className="sharing-button" type="submit">図面情報を更新</button>
      <span>{draft.w} m × {draft.d} m</span>
    </form></details>
    <div className="floor-edit-toolbar" role="group" aria-label="図面の編集方法">
      {modes.map(([value, label, span]) => <button type="button" key={value} className={span ? 'toolbar-span' : undefined} aria-pressed={!calibrating && mode === value} onClick={() => { finishDrag(true); finishPan(); roomCandidates.cancel(); discardSketch(); setCalibrating(false); setMode(value); setPending(null); setSelected(null); setRoomName(''); setError(''); if (value === 'room' && mode === 'room') roomCandidates.detect(); }}>{label}</button>)}
      <button type="button" disabled={!future.length} onClick={() => {
        finishDrag(true); const next = future[future.length - 1], before = snapshot(current.current, next.kind);
        if (!restoreEdit(next)) return;
        setHistory(values => recordDrawingEdit(values, before)); setFuture(values => values.slice(0, -1));
      }}>やり直す</button>
      <button type="button" disabled={!history.length} onClick={() => {
        finishDrag(true); const previous = history[history.length - 1], before = snapshot(current.current, previous.kind);
        if (!restoreEdit(previous)) return;
        setFuture(values => recordDrawingEdit(values, before));
        setHistory(values => values.slice(0, -1));
      }}>元に戻す</button>
      <button type="button" className="toolbar-span" aria-pressed={!calibrating && mode === 'room'} onClick={() => { finishDrag(true); finishPan(); roomCandidates.cancel(); discardSketch(); setCalibrating(false); setMode('room'); setPending(null); setSelected(null); setRoomName(''); setError(''); if (mode === 'room') roomCandidates.detect(); }}>部屋を登録</button>
    </div>
    <button type="button" className="sharing-button" aria-pressed={calibrating} onClick={() => {
      finishDrag(true); finishPan(); discardSketch(); setSelected(null); setPending(null); setError('');
      setCalibrating(true); setMode('measure');
    }}>図面全体のサイズを補正</button>
    {calibrating && <DrawingCalibration plan={draft} points={sketch} byArea={mode === 'room'}
      candidates={roomCandidates} onSelect={selectRoomCandidate}
      onCancel={() => { finishDrag(true); discardSketch(); setCalibrating(false); setMode('select'); setError(''); }}
      onMethod={byArea => { finishDrag(true); discardSketch(); setMode(byArea ? 'room' : 'measure'); setError(''); }}
      onReset={() => { finishDrag(true); changeSketch([], { manual: true }); setError(''); }}
      onApply={next => {
        finishDrag(true); finishPan();
        const before = current.current, entry = snapshot(before);
        if (!replaceDraft(next)) { setError(''); return false; }
        const factor = next.w / before.w;
        replaceSketch(sketchRef.current.map(p => p.map(n => n * factor)));
        setHistory(values => recordDrawingEdit(values, entry)); setFuture([]); setError(''); return true;
      }} />}
    {image ? <div className="floor-underlay-controls"><label><input type="checkbox" checked={showImage} onChange={event => setShowImage(event.target.checked)} />下絵を表示</label>
      <label>下絵の濃さ<input type="range" min="0" max="1" step=".05" value={opacity} onChange={event => setOpacity(Number(event.target.value))} /></label><span>下絵の位置・縮尺は固定</span></div>
      : null}
    <div className="floor-underlay-controls"><label><input type="checkbox" checked={showGrid} onChange={event => setShowGrid(event.target.checked)} />グリッドを表示</label>
      <span>1目盛 {planGridStep(draft)} m・太線 {planGridStep(draft) * 4} m</span></div>
    <div className="floor-underlay-controls" role="group" aria-label="図面の注釈表示">
      {[['names', '部屋名を表示'], ['areas', '部屋の面積を表示'], ['dimensions', '寸法線を表示']].map(([key, label]) => <label key={key}>
        <input type="checkbox" checked={annotationVisibility[key]} onChange={event => {
          finishDrag(true); setAnnotationVisibility(value => ({ ...value, [key]: event.target.checked })); setSelected(null);
        }} />{label}</label>)}
    </div>
    {mode === 'measure' && !calibrating && <div className="drawing-annotation-tools">
      <output aria-live="polite">{measured === null ? sketch.length === 2 ? '2点は0.02 m以上離してください。' : '図面上の2点を指定してください。' : `計測距離：${measured.toFixed(2)} m`}</output>
      <button type="button" className="sharing-button" disabled={measured === null} onClick={() => {
        finishDrag(); const id = uid();
        if (change({ type: 'add-dimension', id, start: sketch[0], end: sketch[1] })) {
          replaceSketch([], false); setMode('select'); setSelected({ kind: 'dimensions', annotationId: id });
          setAnnotationVisibility(value => ({ ...value, dimensions: true }));
        }
      }}>寸法線として記録</button>
      <button type="button" className="sharing-button" disabled={!sketch.length} onClick={() => { finishDrag(true); changeSketch([]); setError(''); }}>計測を取り消す</button>
    </div>}
    {mode === 'room' && !calibrating && <DrawingRoomRegistration plan={draft} image={imageImporting ? null : image} sketch={sketch} name={roomName} focusNameRequest={roomNameFocusRequest}
      onName={setRoomName} candidates={roomCandidates} ocr={imageImporting ? { ...ocr, words: [], busy: false, phase: 'idle', message: '' } : ocr} manual={roomManual}
      snap={roomSnap} onSnap={value => { finishDrag(true); setRoomSnap(value); }}
      onOcrCancel={ocr.cancel}
      onSelect={selectRoomCandidate}
      onUseCandidates={() => { finishDrag(true); replaceSketch(sketchRef.current, false); }}
      onReset={() => { finishDrag(true); changeSketch([], { manual: true }); setError(''); }}
      onCancel={() => { finishDrag(true); roomCandidates.cancel(); discardSketch(); setMode('select'); setError(''); }}
      onSubmit={() => {
        finishDrag(); const id = uid();
        if (change({ type: 'add-room-annotation', id, name: roomName.trim(), points: sketch })) {
          replaceSketch([], false); setRoomName(''); setSelected(null);
          setAnnotationVisibility(value => ({ ...value, names: true, areas: true }));
        }
      }} />}
    {(draft.annotations?.rooms?.length ?? 0) > 0 && <div className="drawing-annotation-tools drawing-room-selection"><label>登録した部屋<select aria-label="登録した部屋" value={selected?.kind === 'rooms' ? selected.annotationId : ''}
      onChange={event => {
        finishDrag(true); discardSketch(); setCalibrating(false); setMode('select'); setPending(null);
        setSelected(event.target.value ? { kind: 'rooms', annotationId: event.target.value } : null);
      }}><option value="">部屋を選択</option>{draft.annotations.rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label></div>}
    {mode === 'select' && annotation && selected.kind === 'rooms' && <form className="drawing-annotation-tools" key={annotation.id + annotation.name}
      onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('roomName')).trim(); change({ type: 'rename-room', ...selected, name }); }}>
      <label>選択した部屋名<input name="roomName" defaultValue={annotation.name} maxLength={ROOM_NAME_MAX_LENGTH} required /></label>
      <small>10文字以内</small>
      <output aria-label="選択した部屋の面積">{polygonArea(annotation.points).toFixed(2)} m²</output>
      <button type="submit" className="sharing-button">部屋名を更新</button>
    </form>}
    {mode !== 'room' && <p role="status">{mode === 'measure' ? '2点を指定して距離を測ります。計測だけでは図面を変更しません。白い点はドラッグ・矢印キーで調整できます。' : mode === 'wall' ? pending ? '壁の終点を指定してください。' : '壁の始点を指定してください。' : ['door', 'window', 'entrance', 'glassdoor'].includes(mode) ? pending ? '開口の終点を指定してください（壁から離れた場所でも指定できます）。' : '壁上で開口の始点を指定してください。' : mode === 'erase' ? '消す壁・扉を選択してください。' : '壁をドラッグして移動。白い点で頂点を編集。壁・頂点は矢印キーでも移動できます。'} Escで途中の操作を取り消せます。</p>}
    {error && !inlineNotice && <p role="alert" className="floor-error">{error}</p>}
    </aside>
    <div className="drawing-stage">
    <div className="floor-edit-toolbar drawing-view-controls" role="group" aria-label="図面の表示倍率">
      <button type="button" aria-label="図面を縮小" disabled={view.zoom <= 1} onClick={() => zoom(view.zoom / 1.2)}>−</button>
      <output aria-label="図面の表示倍率">{Math.round(view.zoom * 100)}%</output>
      <button type="button" aria-label="図面を拡大" disabled={view.zoom >= 4} onClick={() => zoom(view.zoom * 1.2)}>＋</button>
      <button type="button" onClick={() => { finishDrag(true); finishPan(); setView(initialDrawingView); }}>図面全体を表示</button>
      <CameraPanButtons onPan={startPanButtons} onStop={stopPanButtons} drawing />
    </div>
    {inlineNotice && activeNotice && <p role={activeNotice.error ? 'alert' : 'status'}
      className={activeNotice.error ? 'floor-edit-notice floor-error' : 'floor-edit-notice'}>{activeNotice.message}</p>}
    <svg ref={drawing} className="floor-edit-drawing" role="group" aria-label="下絵と間取りの編集図" tabIndex={0}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || drag.current || pan.current) return;
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (delta) {
          event.preventDefault();
          setView(previous => moveDrawingView(previous, previous.x + delta[0] * .1 / previous.zoom, previous.y + delta[1] * .1 / previous.zoom));
        }
      }} viewBox={`${-draft.w * .02 + view.x * draft.w * 1.04} ${-draft.d * .02 + view.y * draft.d * 1.04} ${draft.w * 1.04 / view.zoom} ${draft.d * 1.04 / view.zoom}`}
      onPointerDownCapture={event => {
        if (event.button !== 1 || event.isPrimary === false || drag.current || pan.current) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus();
        const matrix = drawing.current.getScreenCTM();
        if (!matrix) return;
        pan.current = { node: event.currentTarget, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
          scale: matrix.a, before: view };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerDown={event => { if (!drag.current) pickCanvas(event); }} onPointerMove={event => {
        const moving = pan.current;
        if (moving?.pointerId === event.pointerId) {
          setView(moveDrawingView(moving.before,
            moving.before.x - (event.clientX - moving.x) / moving.scale / (draft.w * 1.04),
            moving.before.y - (event.clientY - moving.y) / moving.scale / (draft.d * 1.04)));
          return;
        }
        const active = drag.current;
        if (!active) {
          if (mode === 'room' && (roomManual || !sketchRef.current.length)) roomPoint(event);
          return;
        }
        if (active.pointerId !== event.pointerId) return;
        if (active.action.type === 'move-wall') {
          if (!active.moved && Math.hypot(event.clientX - active.screen[0], event.clientY - active.screen[1]) < 3) return;
          active.moved = true;
          const p = location(event, false);
          if (p) change({ ...active.action, delta: p.map((value, axis) => value - active.origin[axis]) }, true, active.before);
          return;
        }
        const roomVertex = active.action.type === 'move-sketch-point' && mode === 'room';
        const p = roomVertex ? roomPoint(event) : location(event);
        if (p) change({ ...active.action, point: p }, true);
      }} onPointerLeave={() => { if (!drag.current) setSnapPreview(null); }} onPointerUp={event => { if (pan.current?.pointerId === event.pointerId) finishPan(); if (drag.current?.pointerId === event.pointerId) finishDrag(); }} onPointerCancel={() => { finishDrag(true); finishPan(); }} onLostPointerCapture={() => { if (drag.current) finishDrag(true); finishPan(); }}>
      {image && showImage && <image href={image.preview} width={draft.w} height={draft.d} preserveAspectRatio="none" opacity={opacity} pointerEvents="none" />}
      {showGrid && <PlanGrid plan={draft} />}
      {draft.floors.map((f, i) => <polygon key={f.id} role="button" aria-label={`床${i + 1}を選択`} tabIndex={0} points={f.points.map(p => p.join(',')).join(' ')} fill="#4f9985" fillOpacity=".08" stroke={selected?.floorId === f.id ? '#b85320' : '#488e78'} strokeWidth="2" vectorEffect="non-scaling-stroke"
        onPointerDown={event => { if (mode !== 'select' || event.button !== 0 || drag.current) return; event.stopPropagation(); setSelected({ floorId: f.id }); }}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected({ floorId: f.id }); } }} />)}
      <DrawingAnnotations plan={draft} visible={annotationVisibility} selected={selected} fontSize={annotationFont} layer="rooms"
        interactive={mode === 'select'} onSelect={value => { if (!drag.current) setSelected(value); }} />
      {mode === 'room' && roomCandidates.candidates.map((candidate,index) => <g key={candidate.id}
        role="button" aria-label={`部屋候補${index + 1}を選択`} aria-pressed={sameSketch(candidate.points, sketch)} aria-disabled={roomManual}
        tabIndex={roomManual ? -1 : 0} pointerEvents={roomManual ? 'none' : 'auto'} className="drawing-room-candidate"
        onPointerDown={event => {
          if (roomManual || event.button !== 0 || drag.current || pan.current) return;
          event.preventDefault(); event.stopPropagation(); selectRoomCandidate(candidate); event.currentTarget.focus({ preventScroll: true });
        }}
        onKeyDown={event => {
          if (roomManual || !['Enter',' '].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation(); selectRoomCandidate(candidate);
        }}>
        <polygon points={candidate.points.map(p=>p.join(',')).join(' ')} fill="#e8b35c" fillOpacity={sameSketch(candidate.points, sketch) ? '.25' : '.1'} stroke={sameSketch(candidate.points, sketch) ? '#b85320' : '#996424'} strokeDasharray="5 3" strokeWidth={sameSketch(candidate.points, sketch) ? '2' : '1'} vectorEffect="non-scaling-stroke" />
        <text x={candidate.label[0]} y={candidate.label[1]} fontSize={annotationFont} textAnchor="middle" fill="#70430e">候補{index+1}</text>
      </g>)}
      {draft.walls.map((w, i) => <g key={w.id}>
        <line x1={w.start[0]} y1={w.start[1]} x2={w.end[0]} y2={w.end[1]} stroke={selected?.wallId === w.id ? '#b85320' : '#317bda'} strokeWidth={draft.wallThickness * (w.thicknessRatio ?? 1)} opacity=".7" pointerEvents="none" />
        <rect role="button" aria-label={`壁${i + 1}を選択`} tabIndex={0} className={mode === 'select' ? 'floor-edit-wall' : undefined} width={wallLength(w)} height={draft.wallThickness * (w.thicknessRatio ?? 1)} y={-draft.wallThickness * (w.thicknessRatio ?? 1) / 2}
          transform={`translate(${w.start.join(' ')}) rotate(${Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]) * 180 / Math.PI})`}
          fill="transparent" stroke="transparent" strokeWidth="16" vectorEffect="non-scaling-stroke" onPointerDown={event => pickWall(event, w)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectWall(w); }
            const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[event.key];
            if (mode !== 'select' || !delta || drag.current) return;
            event.preventDefault(); event.stopPropagation(); setSelected({ wallId: w.id });
            change({ type: 'move-wall', wallId: w.id, delta: delta.map(value => value * (event.shiftKey ? .1 : .01)) });
          }} />
        {w.openings.map((o, index) => {
          const a = at(w, o.offset), thickness = draft.wallThickness * (w.thicknessRatio ?? 1);
          const angle = Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]) * 180 / Math.PI;
          const doorLike = ['door', 'entrance'].includes(o.kind);
          const label = o.kind === 'entrance' ? '玄関扉' : o.kind === 'glassdoor' ? 'ガラス引き戸' : o.kind === 'door' ? '扉' : '窓';
          const fill = o.kind === 'window' ? '#77d8e8' : o.kind === 'entrance' ? '#f6e3c2' : o.kind === 'glassdoor' ? '#cfe4ea' : '#fff';
          const entranceSide = o.kind === 'entrance' ? openingLabelSide(w, o) : 0;
          return <g key={o.id} transform={`translate(${a.join(' ')}) rotate(${angle})`}>
            <rect role="button" tabIndex={0} aria-label={`${label}${index + 1}を選択`} width={o.width} height={thickness} y={-thickness / 2}
              fill={fill}
              onPointerDown={event => {
                if (event.button !== 0 || drag.current) return;
                // 消すモードでは扉・窓の開口だけを取り除き、壁自体は残す。
                if (mode === 'erase') {
                  event.stopPropagation();
                  if (change({ type: 'remove-opening', wallId: w.id, openingId: o.id })) setSelected(null);
                  return;
                }
                if (mode !== 'select') { pickWall(event, w); return; }
                event.stopPropagation(); setSelected({ wallId: w.id, openingId: o.id });
              }}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (mode === 'erase') { if (change({ type: 'remove-opening', wallId: w.id, openingId: o.id })) setSelected(null); } else setSelected({ wallId: w.id, openingId: o.id }); } }} />
            {doorLike && <path d={`M${o.width} 0 A${o.width} ${o.width} 0 0 1 0 ${o.width}`} fill="none" stroke={o.kind === 'entrance' ? '#8a4a2d' : '#8a6a4d'} strokeWidth=".04" pointerEvents="none" />}
            {doorLike && o.open === true && <line x1="0" y1="0" x2="0" y2={o.width} stroke={o.kind === 'entrance' ? '#8a4a2d' : '#8a6a4d'} strokeWidth=".04" pointerEvents="none" />}
            {o.kind === 'entrance' && <text x={o.width / 2} y={entranceSide * (thickness / 2 + .34)} textAnchor="middle" dominantBaseline="middle" fontSize=".26" fill="#8a4a2d" stroke="#fff" strokeWidth=".04" paintOrder="stroke" pointerEvents="none">玄関</text>}
            {o.kind === 'glassdoor' && [1 / 3, 2 / 3].map(f => <line key={f} x1={o.width * f} y1={-thickness / 2} x2={o.width * f} y2={thickness / 2} stroke="#7fb8c6" strokeWidth=".02" pointerEvents="none" />)}
          </g>;
        })}
      </g>)}
      {mode === 'select' && wall && !opening && ['start', 'end'].map(side => handle(`壁の${side === 'start' ? '始点' : '終点'}`, wall[side], { type: 'move-wall-point', wallId: wall.id, side }))}
      {mode === 'select' && floor && floor.points.map((p, i) => handle(`床の頂点${i + 1}`, p, { type: 'move-floor-point', floorId: floor.id, index: i }))}
      {mode === 'select' && opening && ['start', 'end'].map(side => handle(`開口の${side === 'start' ? '始点' : '終点'}`, at(wall, opening.offset + (side === 'end' ? opening.width : 0)), { type: 'move-opening-point', wallId: wall.id, openingId: opening.id, side }))}
      <DrawingAnnotations plan={draft} visible={annotationVisibility} selected={selected} fontSize={annotationFont} layer="dimensions"
        interactive={mode === 'select'} onSelect={value => { if (!drag.current) setSelected(value); }} />
      {mode === 'select' && annotation && (selected.kind === 'rooms' ? annotation.points.map((p, index) =>
        handle(`部屋の頂点${index + 1}`, p, { type: 'move-annotation-point', ...selected, index })) : ['start', 'end'].map(side =>
        handle(`寸法線の${side === 'start' ? '始点' : '終点'}`, annotation[side], { type: 'move-annotation-point', ...selected, side })))}
      {['measure', 'room'].includes(mode) && <g>
        <polyline points={sketch.map(p => p.join(',')).join(' ')} fill="none" stroke="#b85320" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {mode === 'room' && sketch.length >= 3 && <line x1={sketch[sketch.length - 1][0]} y1={sketch[sketch.length - 1][1]} x2={sketch[0][0]} y2={sketch[0][1]} stroke="#b85320" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        {sketch.map((p, index) => handle(`${mode === 'measure' ? '計測点' : '部屋指定点'}${index + 1}`, p, { type: 'move-sketch-point', index }))}
      </g>}
      {pending && <circle cx={pending.point[0]} cy={pending.point[1]} r={draft.w * .012 / view.zoom} fill="#b85320" pointerEvents="none" />}
      {snapPreview && <g pointerEvents="none" aria-label="壁への吸着位置">
        <circle cx={snapPreview[0]} cy={snapPreview[1]} r={annotationFont * .65} fill="none" stroke="#167b68" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={`M${snapPreview[0] - annotationFont} ${snapPreview[1]}h${annotationFont * 2} M${snapPreview[0]} ${snapPreview[1] - annotationFont}v${annotationFont * 2}`} stroke="#167b68" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </g>}
    </svg>
    <span className="drawing-navigation-hint">ホイール押し込み：移動 · スクロール：ズーム</span>
    </div>
    <div className="floor-edit-toolbar drawing-selection-actions">
      {annotation && <button type="button" onClick={() => { if (change({ type: 'remove-annotation', ...selected })) setSelected(null); }}>{selected.kind === 'rooms' ? '選択した部屋を削除' : '選択した寸法線を削除'}</button>}
      {wall && <button type="button" onClick={() => { if (change(opening ? { type: 'remove-opening', wallId: wall.id, openingId: opening.id } : { type: 'remove-wall', wallId: wall.id })) setSelected(null); }}>{opening ? '選択した開口を削除' : '選択した壁を削除'}</button>}
      {floor && <>
        <button type="button" onClick={() => {
          const index = selected.floorPoint ?? 0;
          if (change({ type: 'insert-floor-point', floorId: floor.id, index })) setSelected(value => ({ ...value, floorPoint: index + 1 }));
        }}>辺{(selected.floorPoint ?? 0) + 1}に頂点を追加</button>
        <button type="button" disabled={floor.points.length <= 3} onClick={() => {
          if (change({ type: 'remove-floor-point', floorId: floor.id, index: selected.floorPoint ?? 0 })) setSelected(value => ({ ...value, floorPoint: 0 }));
        }}>頂点{(selected.floorPoint ?? 0) + 1}を削除</button>
      </>}
    </div>
    <div className="floor-edit-actions">
      <button type="button" className="sharing-button" onClick={() => { finishDrag(); if (commitMetadata()) onApply(current.current); }}>図面を保存</button>
      <button type="button" className="sharing-button primary" onClick={() => { finishDrag(); if (commitMetadata()) onPreview(current.current); }}>図面から3Dを表示</button>
    </div>
  </section>;
}

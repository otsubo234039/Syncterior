import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CameraPanButtons } from './camera-pan-buttons';
import { PlanGrid } from './plan-grid';
import { planGridStep } from '../utils/plan-grid';
import { editFloorPlan } from '../utils/floor-plan-edit';
import { wallLength } from '../utils/floor-plan';
import { uid } from '../utils/furniture';
import { initialDrawingView, moveDrawingView, zoomDrawingView } from '../utils/drawing-view';

export function FloorPlanEditor({ plan, image, onApply, onChange, onPreview, inlineNotice = false, workspaceNotice = null }) {
  const drawing = useRef(null), drag = useRef(null), metadata = useRef(null);
  const [draft, setDraft] = useState(plan);
  const current = useRef(draft); current.current = draft;
  const [mode, setMode] = useState('select'), [selected, setSelected] = useState(null);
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
  const [history, setHistory] = useState([]), [future, setFuture] = useState([]);
  const replaceDraft = next => { current.current = next; setDraft(next); onChange?.(next); };
  const finishDrag = (cancel = false) => {
    const active = drag.current; drag.current = null;
    if (!active) return;
    if (cancel) { replaceDraft(active.before); setError(''); }
    else if (current.current !== active.before) {
      setHistory(values => [...values.slice(-99), active.before]); setFuture([]);
    }
    if (active.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
  };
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
  const change = (action, continuous = false, source = current.current) => {
    const before = current.current, next = editFloorPlan(source, action);
    if (!next) { setError('交差・重なり・壁や開口の寸法を確認してください。'); return false; }
    setError('');
    if (next !== before) {
      if (!continuous) { setHistory(values => [...values.slice(-99), before]); setFuture([]); }
      replaceDraft(next);
    }
    return true;
  };
  const wall = draft.walls.find(w => w.id === selected?.wallId);
  const opening = wall?.openings.find(o => o.id === selected?.openingId);
  const floor = draft.floors.find(f => f.id === selected?.floorId);
  const at = (w, offset) => {
    const length = wallLength(w);
    return w.start.map((value, axis) => value + (w.end[axis] - value) * offset / length);
  };
  const selectWall = w => {
    if (mode === 'erase') {
      if (change({ type: 'remove-wall', wallId: w.id })) setSelected(null);
    } else setSelected({ wallId: w.id });
  };
  const pickWall = (event, w) => {
    if (event.button !== 0 || drag.current) return;
    event.stopPropagation();
    if (mode === 'wall') { pickCanvas(event); return; }
    if (mode === 'door' || mode === 'window') {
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
    } else if (mode === 'select') setSelected(null);
  }
  const handle = (label, p, action) => <g key={label} role="button" aria-label={label} tabIndex={0} className="floor-edit-handle" transform={`translate(${p[0]} ${p[1]})`}
    onFocus={() => { if (action.floorId) setSelected(value => ({ ...value, floorPoint: action.index })); }}
    onPointerDown={event => {
      if (event.button !== 0 || drag.current) return;
      event.stopPropagation();
      if (action.floorId) setSelected(value => ({ ...value, floorPoint: action.index }));
      drag.current = { node: event.currentTarget, pointerId: event.pointerId, before: current.current, action };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onKeyDown={event => {
      const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[event.key];
      if (!delta) return;
      event.preventDefault(); event.stopPropagation();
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
  const modes = [['select', '選択・線や頂点を動かす'], ['wall', '壁を追加'], ['erase', '線を消す'], ['door', '扉を追加'], ['window', '窓を追加']];
  const activeNotice = error ? { error: true, message: error } : workspaceNotice;
  return <section className="drawing-editor" aria-label="図面の編集" onKeyDown={event => {
    if (event.key === 'Escape' && (drag.current || pan.current || pending)) {
      event.preventDefault(); finishDrag(true); finishPan(); setPending(null);
    }
  }}>
    <aside className="drawing-tools" aria-label="作図ツール">
    <details className="drawing-metadata-panel"><summary>図面情報：{draft.name} / 壁の高さ {draft.h} m</summary><form ref={metadata} key={`${draft.name}:${draft.h}`} className="drawing-metadata" onSubmit={event => {
      event.preventDefault(); commitMetadata();
    }}>
      <label>図面名<input name="name" defaultValue={draft.name} required maxLength={80} /></label>
      <label>壁の高さ (m)<input name="height" type="number" defaultValue={draft.h} min=".5" max="10" step=".1" required /></label>
      <button className="sharing-button" type="submit">図面情報を更新</button>
      <span>{draft.w} m × {draft.d} m</span>
    </form></details>
    <div className="floor-edit-toolbar" role="group" aria-label="図面の編集方法">
      {modes.map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => { finishDrag(true); finishPan(); setMode(value); setPending(null); setSelected(null); setError(''); }}>{label}</button>)}
      <button type="button" disabled={!history.length} onClick={() => {
        finishDrag(true); const before = current.current; setFuture(values => [...values, before]);
        const previous = history[history.length - 1]; replaceDraft(previous);
        setHistory(values => values.slice(0, -1)); setSelected(null); setPending(null); setError('');
      }}>元に戻す</button>
      <button type="button" disabled={!future.length} onClick={() => {
        const before = current.current; setHistory(values => [...values, before]); const next = future[future.length - 1];
        replaceDraft(next); setFuture(values => values.slice(0, -1)); setSelected(null); setPending(null); setError('');
      }}>やり直す</button>
    </div>
    {image ? <div className="floor-underlay-controls"><label><input type="checkbox" checked={showImage} onChange={event => setShowImage(event.target.checked)} />下絵を表示</label>
      <label>下絵の濃さ<input type="range" min="0" max="1" step=".05" value={opacity} onChange={event => setOpacity(Number(event.target.value))} /></label><span>下絵の位置・縮尺は固定</span></div>
      : null}
    <div className="floor-underlay-controls"><label><input type="checkbox" checked={showGrid} onChange={event => setShowGrid(event.target.checked)} />グリッドを表示</label>
      <span>1目盛 {planGridStep(draft)} m・太線 {planGridStep(draft) * 4} m</span></div>
    <p role="status">{mode === 'wall' ? pending ? '壁の終点を指定してください。' : '壁の始点を指定してください。' : mode === 'door' || mode === 'window' ? pending ? '同じ壁上で開口の終点を指定してください。' : '壁上で開口の始点を指定してください。' : mode === 'erase' ? '消す壁を選択してください。' : '壁をドラッグして移動。白い点で頂点を編集。壁・頂点は矢印キーでも移動できます。'} Escで途中の操作を取り消せます。</p>
    {error && !inlineNotice && <p role="alert" className="floor-error">{error}</p>}
    </aside>
    <div className="drawing-stage">
    <div className="floor-edit-toolbar drawing-view-controls" role="group" aria-label="図面の表示倍率">
      <button type="button" aria-label="図面を縮小" disabled={view.zoom <= 1} onClick={() => zoom(view.zoom / 1.2)}>−</button>
      <output aria-label="図面の表示倍率">{Math.round(view.zoom * 100)}%</output>
      <button type="button" aria-label="図面を拡大" disabled={view.zoom >= 4} onClick={() => zoom(view.zoom * 1.2)}>＋</button>
      <button type="button" onClick={() => { finishDrag(true); finishPan(); setView(initialDrawingView); }}>図面全体を表示</button>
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
        if (!active || active.pointerId !== event.pointerId) return;
        if (active.action.type === 'move-wall') {
          if (!active.moved && Math.hypot(event.clientX - active.screen[0], event.clientY - active.screen[1]) < 3) return;
          active.moved = true;
          const p = location(event, false);
          if (p) change({ ...active.action, delta: p.map((value, axis) => value - active.origin[axis]) }, true, active.before);
          return;
        }
        const p = location(event); if (p) change({ ...active.action, point: p }, true);
      }} onPointerUp={event => { if (pan.current?.pointerId === event.pointerId) finishPan(); if (drag.current?.pointerId === event.pointerId) finishDrag(); }} onPointerCancel={() => { finishDrag(true); finishPan(); }} onLostPointerCapture={() => { if (drag.current) finishDrag(true); finishPan(); }}>
      {image && showImage && <image href={image.preview} width={draft.w} height={draft.d} preserveAspectRatio="none" opacity={opacity} pointerEvents="none" />}
      {showGrid && <PlanGrid plan={draft} />}
      {draft.floors.map((f, i) => <polygon key={f.id} role="button" aria-label={`床${i + 1}を選択`} tabIndex={0} points={f.points.map(p => p.join(',')).join(' ')} fill="#4f9985" fillOpacity=".08" stroke={selected?.floorId === f.id ? '#b85320' : '#488e78'} strokeWidth="2" vectorEffect="non-scaling-stroke"
        onPointerDown={event => { if (mode !== 'select' || event.button !== 0 || drag.current) return; event.stopPropagation(); setSelected({ floorId: f.id }); }}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected({ floorId: f.id }); } }} />)}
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
          return <rect key={o.id} role="button" tabIndex={0} aria-label={`${o.kind === 'door' ? '扉' : '窓'}${index + 1}を選択`} width={o.width} height={thickness} y={-thickness / 2}
            transform={`translate(${a.join(' ')}) rotate(${Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]) * 180 / Math.PI})`}
            fill={o.kind === 'door' ? '#fff' : '#77d8e8'}
            onPointerDown={event => { if (event.button !== 0 || drag.current) return; if (mode !== 'select') { pickWall(event, w); return; } event.stopPropagation(); setSelected({ wallId: w.id, openingId: o.id }); }}
            onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (mode === 'erase') selectWall(w); else setSelected({ wallId: w.id, openingId: o.id }); } }} />;
        })}
      </g>)}
      {mode === 'select' && wall && !opening && ['start', 'end'].map(side => handle(`壁の${side === 'start' ? '始点' : '終点'}`, wall[side], { type: 'move-wall-point', wallId: wall.id, side }))}
      {mode === 'select' && floor && floor.points.map((p, i) => handle(`床の頂点${i + 1}`, p, { type: 'move-floor-point', floorId: floor.id, index: i }))}
      {mode === 'select' && opening && ['start', 'end'].map(side => handle(`開口の${side === 'start' ? '始点' : '終点'}`, at(wall, opening.offset + (side === 'end' ? opening.width : 0)), { type: 'move-opening-point', wallId: wall.id, openingId: opening.id, side }))}
      {pending && <circle cx={pending.point[0]} cy={pending.point[1]} r={draft.w * .012 / view.zoom} fill="#b85320" pointerEvents="none" />}
    </svg>
    <CameraPanButtons onPan={startPanButtons} onStop={stopPanButtons} drawing />
    <span className="drawing-navigation-hint">ホイール押し込み：移動 · スクロール：ズーム</span>
    </div>
    <div className="floor-edit-toolbar drawing-selection-actions">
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

import React, { useEffect, useRef, useState } from 'react';
import { wallLength } from '../utils/floor-plan';
import { calibrateFloorPlan, calibrateFloorPlanByTatami, calibrateFloorPlanByPolygon, calibrationInputError, measurementArea, measurementLength, measurementPolygonArea } from '../utils/floor-plan-calibration';
import { readFloorPlanImage, recognizeFloorPlan } from '../utils/floor-plan-image';
import { restoreDrawingImage } from '../utils/drawing-image';
import { fullImageCrop } from '../utils/floor-plan-image-crop';
import { ImageAnalysisCrop } from './image-analysis-crop';

export function FloorPlanImporter({ customPlan, sourceImage, generation, importing = false, onImageRequest, isImageRequestCurrent, onNewImage, onImageAnalyzed, onSelectionChange, convertToDrawing, disabled, compact = false }) {
  const [draft, setDraft] = useState(customPlan);
  const [image, setImage] = useState(null);
  const [scope, setScope] = useState('all');
  const [source, setSource] = useState(null);
  const [selection, setSelection] = useState(null);
  const selectionChange = useRef(onSelectionChange); selectionChange.current = onSelectionChange;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [points, setPoints] = useState([]);
  const [target, setTarget] = useState(0);
  const [length, setLength] = useState('');
  const [method, setMethod] = useState('length');
  const [areaMode, setAreaMode] = useState('room');
  const [closed, setClosed] = useState(false);
  const [tatami, setTatami] = useState('');
  const [areaPerTatami, setAreaPerTatami] = useState('1.62');
  const [undo, setUndo] = useState(null);
  const drawingRef = useRef(null);
  const [pointRadius, setPointRadius] = useState(0);
  useEffect(() => {
    const svg = drawingRef.current; if (!svg) return;
    const update = () => {
      const matrix = svg.getScreenCTM();
      const scale = matrix && Math.hypot(matrix.a, matrix.b);
      if (scale > 0) setPointRadius((window.matchMedia('(pointer: coarse)').matches ? 20 : 12) / scale);
    };
    const observer = new ResizeObserver(update); observer.observe(svg); update();
    return () => observer.disconnect();
  }, [draft?.w, draft?.d, Boolean(selection)]);
  const request = useRef(null), dragging = useRef(null), suppressClick = useRef(false);
  const newDocument = useRef(false);
  useEffect(() => {
    // 変換を確定するまで、現在の図面の編集と画像解析を独立して維持する。
    if (!customPlan || importing) return;
    request.current?.abort(); releaseDrag(); setBusy(false);
    setSelection(null); selectionChange.current?.(false);
    if (sourceImage?.preview !== image?.preview) setSource(null);
    setDraft(customPlan); setImage(sourceImage ?? null); setPoints([]); setTarget(0); setLength(''); setTatami(''); setUndo(null);
    setClosed(false);
    setError(''); setMessage('');
    newDocument.current = false;
  }, [customPlan, sourceImage?.preview, generation, importing]);
  useEffect(() => () => { request.current?.abort(); releaseDrag(); selectionChange.current?.(false); }, []);
  useEffect(() => { if (disabled) { request.current?.abort(); releaseDrag(); setBusy(false); } }, [disabled]);

  function cancelSelection() {
    request.current?.abort(); setBusy(false);
    setMessage(selection?.previousMessage ?? ''); setSelection(null); selectionChange.current?.(false);
  }
  function selectSource() {
    if (!source) return;
    request.current?.abort(); releaseDrag(); setBusy(false); setError('');
    onImageRequest?.(); setSelection({ ...source, previousMessage: message });
    selectionChange.current?.(true); setMessage('解析する範囲を指定してください。');
  }
  async function analyze(file, crop) {
    releaseDrag(); request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    const ticket = file ? onImageRequest?.() : undefined;
    setBusy(true); setError(''); setMessage('画像を解析中…');
    try {
      const nextImage = file ? await readFloorPlanImage(file, { crop, signal: controller.signal,
        backgroundImage: selection?.image ?? source?.image }) : image?.pixels ? image : await restoreDrawingImage(image, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (file && isImageRequestCurrent?.(ticket) === false) {
        setBusy(false); setMessage(''); controller.abort(); return;
      }
      if (file && scope === 'area' && !crop) {
        setSelection({ file, image: nextImage, crop: { ...fullImageCrop }, previousMessage: message });
        selectionChange.current?.(true); setMessage('解析する範囲を指定してください。'); return;
      }
      if (file) {
        if (onNewImage && !await onNewImage(ticket)) {
          if (!controller.signal.aborted) { setBusy(false); setMessage(''); }
          controller.abort(); return;
        }
        if (controller.signal.aborted) return;
        setSource({ file, image: selection?.image ?? nextImage, crop: crop ?? { ...fullImageCrop } });
        setSelection(null); selectionChange.current?.(false);
        newDocument.current = true;
        setImage(nextImage); setDraft(null); setPoints([]); setTarget(0); setLength(''); setTatami(''); setUndo(null);
        setClosed(false);
      }
      const result = await recognizeFloorPlan(nextImage, controller.signal);
      if (controller.signal.aborted) return;
      const analyzedImage = { ...nextImage, roomCandidates: result.roomCandidates };
      onImageAnalyzed?.(analyzedImage);
      setImage(analyzedImage); setDraft(result.plan); setPoints([]); setTarget(0); setLength(''); setTatami(''); setUndo(null); setClosed(false);
      setMessage('解析できました。サイズを合わせてください。');
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause.message || '画像を読み込めませんでした。'); setMessage('');
      }
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  function location(event) {
    const svg = event.currentTarget.ownerSVGElement ?? event.currentTarget, matrix = svg.getScreenCTM();
    if (!matrix || !draft) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [Math.max(0, Math.min(1, p.x / draft.w)), Math.max(0, Math.min(1, p.y / draft.d))];
  }
  function setPoint(index, point) {
    if (!point || disabled || busy) return;
    setPoints(previous => { const next = [...previous]; next[Math.min(index, next.length)] = point; return next; });
    setError('');
  }
  function pick(event) {
    if (disabled || busy || dragging.current !== null) return;
    if (suppressClick.current) { suppressClick.current = false; return; }
    if (byPolygon) {
      if (areaMode === 'room' || closed) return;
      const point = location(event);
      if (point) setPoints(previous => previous.length < 64 ? [...previous, point] : previous);
      setError(''); return;
    }
    setPoint(target, location(event)); setTarget(1);
  }
  function releaseDrag() {
    const active = dragging.current; dragging.current = null;
    if (active) suppressClick.current = true;
    if (active?.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
  }
  const byArea = method === 'tatami';
  const byPolygon = byArea && areaMode !== 'rectangle';
  const polygonArea = draft && measurementPolygonArea(draft, points);
  const measured = draft && (byPolygon ? closed ? polygonArea : null : byArea ? measurementArea(draft, points) : measurementLength(draft, points));
  const roomCandidates = image?.roomCandidates ?? [];
  const selectRoom = region => { if (disabled || busy) return; releaseDrag(); setPoints(region.map(p => [...p])); setClosed(true); setError(''); };
  const drawingInstruction = compact
    ? byPolygon ? '部屋を選ぶか、図面を3点以上タップして輪郭を指定してください。'
      : byArea ? '図面の対角2点をタップしてください。帖数は壁心が目安です。'
        : '実測区間の始点と終点を図面上でタップしてください。'
    : byPolygon ? '帖数が分かる部屋を選ぶか、輪郭を囲んでください。広告の帖数は壁の中心を目安にします。'
      : byArea ? '部屋の対角2点を選んでください。広告の帖数は壁の中心を目安にします。'
        : '実測した区間の始点・終点を選んでください。';
  const pointInstruction = compact
    ? `点はドラッグで微調整できます。${!image ? '下絵がないため、図面の形状を表示しています。' : ''}`
    : `点はドラッグ、または選択して矢印キーで微調整できます。${!image ? '下絵がないため、図面の形状を表示しています。' : ''}`;
  const measurementStatus = byPolygon
    ? measured === null
      ? compact ? '候補を選ぶか、3〜64点で輪郭を指定して閉じてください。' : '部屋候補を選ぶか、交差しない輪郭を3〜64点で指定して閉じてください。'
      : '部屋の帖数を入力してください。'
    : points.length < 2
      ? compact ? `図面をタップして${points.length === 0 ? '始点' : '終点'}を指定してください。` : `${points.length === 0 ? '始点' : '終点'}を図面上で指定してください。`
      : measured === null
        ? compact ? '点が近すぎます。間隔をあけてタップしてください。' : '2点が近すぎます。離れた位置を指定してください。'
        : byArea ? '部屋の帖数を入力してください。' : '実測した長さを入力してください。';
  return <details className="floor-import">
    <summary onClick={event => { if (compact) event.preventDefault(); }}>間取り画像を図面へ変換</summary>
    <p>{compact ? '画像を解析し、実測値か帖数で縮尺を調整します。' : '画像を端末内で解析し、長さか帖数でサイズを合わせます。'}</p>
    {disabled && <p role="status">{compact ? '個人編集でのみ使えます。' : '図面への変換は個人編集中に利用できます。'}</p>}
    <fieldset disabled={disabled || busy} className="floor-import-controls">
      <label>解析範囲<select value={scope} onChange={event => {
        setScope(event.target.value);
        if (event.target.value === 'area') selectSource(); else if (selection) cancelSelection();
      }}><option value="all">画像全体</option><option value="area">範囲を指定</option></select></label>
      <label>間取り画像<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ''; if (file) void analyze(file);
      }} /></label>
      <button className="sharing-button" disabled={!image || Boolean(selection)} onClick={() => analyze()}>画像を再解析</button>
      {source && !selection && <button className="sharing-button" onClick={() => { setScope('area'); selectSource(); }}>解析範囲を変更</button>}
    </fieldset>
    {selection && <ImageAnalysisCrop image={selection.image} crop={selection.crop} disabled={disabled || busy}
      onChange={crop => setSelection(previous => previous ? { ...previous, crop } : previous)}
      onAnalyze={() => analyze(selection.file, selection.crop)} onCancel={cancelSelection} />}
    {busy && <button className="sharing-button" onClick={() => { request.current?.abort(); setBusy(false); setMessage('解析を中止しました。'); }}>解析を中止</button>}
    <p role="status" aria-live="polite">{message}</p>
    {!busy && !selection && image?.backgroundMask && draft?.walls.length === 0 && <p role="status" className="floor-error">
      壁の候補が見つかりませんでした。解析範囲を広げて再解析するか、図面へ変換した後に壁を追加してください。
    </p>}
    {error && <p role="alert" className="floor-error">{error}</p>}
    {draft && !selection && <fieldset disabled={disabled || busy} className="floor-editor">
      <div className="floor-editor-grid">
        <div>
          <svg ref={drawingRef} className="floor-drawing" viewBox={`0 0 ${draft.w} ${draft.d}`} role="group" aria-label="壁候補と計測区間の図" onPointerDownCapture={() => { if (!dragging.current) suppressClick.current = false; }} onClick={pick}>
            {image && <image href={image.preview} width={draft.w} height={draft.d} preserveAspectRatio="none" />}
            {draft.floors.map(f => <polygon key={f.id} points={f.points.map(p => p.join(',')).join(' ')} fill="#4f99851a" stroke="#488e78" strokeWidth={draft.w * .002} />)}
            {draft.walls.map(w => <line className="floor-wall" key={w.id} x1={w.start[0]} y1={w.start[1]} x2={w.end[0]} y2={w.end[1]} stroke="#317bda" strokeWidth={Math.max(draft.wallThickness * (w.thicknessRatio ?? 1), draft.w * .006)} opacity=".6" />)}
            {draft.walls.flatMap(w => w.openings.map(o => {
              const size = wallLength(w), at = distance => [w.start[0] + (w.end[0] - w.start[0]) * distance / size, w.start[1] + (w.end[1] - w.start[1]) * distance / size];
              const a = at(o.offset), b = at(o.offset + o.width);
              return <line key={o.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={o.kind === 'door' ? '#fff' : '#77d8e8'} strokeWidth={Math.max(draft.wallThickness * (w.thicknessRatio ?? 1), draft.w * .01)} pointerEvents="none" />;
            }))}
            {byPolygon && areaMode === 'room' && roomCandidates.map((region, i) => <polygon key={i} role="button" tabIndex={disabled || busy ? -1 : 0}
              aria-label={`部屋候補${i + 1}`} aria-disabled={disabled || busy} points={region.map(([x, y]) => `${x * draft.w},${y * draft.d}`).join(' ')}
              fill="#2b9b7950" stroke="#227654" strokeWidth={draft.w * .003} className="floor-room-candidate"
              onClick={event => { event.stopPropagation(); selectRoom(region); }}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); selectRoom(region); } }} />)}
            {byPolygon && points.length > 0 && <polyline className="floor-measure-polygon"
              points={[...points, ...(closed ? [points[0]] : [])].map(([x, y]) => `${x * draft.w},${y * draft.d}`).join(' ')}
              fill={closed ? '#d3632526' : 'none'} stroke="#d36325" strokeWidth={draft.w * .006} pointerEvents="none" />}
            {!byPolygon && points.length === 2 && (byArea
              ? <rect className="floor-measure-area" x={Math.min(points[0][0], points[1][0]) * draft.w} y={Math.min(points[0][1], points[1][1]) * draft.d}
                width={Math.abs(points[1][0] - points[0][0]) * draft.w} height={Math.abs(points[1][1] - points[0][1]) * draft.d}
                fill="#d3632526" stroke="#d36325" strokeWidth={draft.w * .006} pointerEvents="none" />
              : <line className="floor-measurement" x1={points[0][0] * draft.w} y1={points[0][1] * draft.d} x2={points[1][0] * draft.w} y2={points[1][1] * draft.d} stroke="#d36325" strokeWidth={draft.w * .006} pointerEvents="none" />)}
            {points.map((p, i) => <g key={i} role="button" tabIndex={disabled || busy ? -1 : 0} aria-label={byPolygon ? `輪郭の頂点${i + 1}` : `計測の${i === 0 ? '始点' : '終点'}`} aria-disabled={disabled || busy}
              transform={`translate(${p[0] * draft.w} ${p[1] * draft.d})`} className="floor-measure-point"
              onClick={event => { suppressClick.current = false; event.stopPropagation(); }}
              onPointerDown={event => {
                if (disabled || busy || event.button !== 0) return;
                const at = location(event); if (!at) return;
                event.stopPropagation(); dragging.current = { index: i, node: event.currentTarget, pointerId: event.pointerId, offset: at.map((n, axis) => n - p[axis]) };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={event => {
                const active = dragging.current, at = location(event);
                if (active?.index === i && at) setPoint(i, at.map((n, axis) => Math.max(0, Math.min(1, n - active.offset[axis]))));
              }}
              onPointerUp={releaseDrag} onPointerCancel={releaseDrag} onLostPointerCapture={event => { if (dragging.current?.node === event.currentTarget) dragging.current = null; }}
              onKeyDown={event => {
                if (event.key === 'Escape') { event.preventDefault(); releaseDrag(); return; }
                const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
                if (!delta || disabled || busy) return;
                event.preventDefault(); setPoint(i, p.map((n, axis) => Math.max(0, Math.min(1, n + delta[axis] * (event.shiftKey ? .02 : .002)))));
              }}>
              <circle r={pointRadius} fill="transparent" stroke="none" strokeWidth="0" pointerEvents="fill" />
              <circle r={draft.w * .01} fill="#d36325" stroke="#fff" strokeWidth={draft.w * .003} pointerEvents="none" />
            </g>)}
          </svg>
          <p>{drawingInstruction}</p>
          <p>{pointInstruction}</p>
        </div>
        <div className="floor-fields">
          <h3>サイズを合わせる</h3>
          <label>サイズ合わせの方法<select value={method} onChange={event => {
            releaseDrag(); setMethod(event.target.value); setPoints([]); setTarget(0); setClosed(false); setError(''); setMessage('');
          }}>
            <option value="length">一辺の実測値</option>
            <option value="tatami">部屋の帖数（概算）</option>
          </select></label>
          {byArea && <>
            <label>帖数の対象<select value={areaMode} onChange={event => { releaseDrag(); setAreaMode(event.target.value); setPoints([]); setTarget(0); setClosed(false); setError(''); }}>
              <option value="room">自動認識した部屋</option><option value="polygon">輪郭を指定</option><option value="rectangle">長方形を指定</option>
            </select></label>
            <p>{compact ? '輪郭を確認し、必要なら囲み直してください。帖数は概算です。' : '部屋の輪郭を確認してください。合わない場合は手動で囲み直せます。帖数補正は概算です。'}</p>
          </>}
          {byPolygon ? <div className="floor-toolbar">
            {areaMode === 'room' && <p>{roomCandidates.length
              ? compact ? '図上の部屋をタップしてください。' : '図上の部屋を選んでください。'
              : compact ? '候補なし。「輪郭を指定」に切り替えてください。' : '部屋候補が見つかりません。「輪郭を指定」でもサイズを合わせられます。'}</p>}
            {areaMode === 'polygon' && <>
              <button type="button" className="sharing-button" disabled={polygonArea === null || !points.length || closed} onClick={() => setClosed(true)}>輪郭を閉じる</button>
              <button type="button" className="sharing-text-button" disabled={!points.length || closed} onClick={() => setPoints(previous => previous.slice(0, -1))}>最後の点を取り消す</button>
              <button type="button" className="sharing-text-button" onClick={() => { releaseDrag(); setPoints([]); setClosed(false); setError(''); }}>輪郭を選び直す</button>
            </>}
          </div> : <div className="floor-toolbar">
            <button className="sharing-button" aria-pressed={target === 0} onClick={() => setTarget(0)}>始点を指定</button>
            <button className="sharing-button" aria-pressed={target === 1} disabled={!points.length} onClick={() => setTarget(1)}>終点を指定</button>
            <button className="sharing-text-button" onClick={() => { releaseDrag(); setPoints([]); setTarget(0); setError(''); }}>2点を選び直す</button>
          </div>}
          <p role="status">{measurementStatus}</p>
          <form onSubmit={event => {
            event.preventDefault();
            const inputError = calibrationInputError(draft, byPolygon && !closed ? [] : points, { byArea, byPolygon, length: Number(length), tatami: Number(tatami), areaPerTatami: Number(areaPerTatami) });
            if (inputError) { setError(inputError); return; }
            const next = byArea
              ? (byPolygon ? calibrateFloorPlanByPolygon : calibrateFloorPlanByTatami)(draft, points, Number(tatami), Number(areaPerTatami))
              : calibrateFloorPlan(draft, points, Number(length));
            if (!next) { setError('補正後の寸法が対応範囲外です。'); return; }
            if (next === draft) { setError(''); setMessage(byArea ? '帖数の面積に一致しています（概算）。' : '長さは一致しています。'); return; }
            setUndo(draft); setDraft(next); setError(''); setMessage(byArea ? '全体のサイズを補正しました（概算）。' : '全体のサイズを補正しました。');
          }}>
            {byArea ? <>
              <label>選択した部屋の帖数<input type="number" min="0" step="any" required value={tatami} onChange={event => setTatami(event.target.value)} /></label>
              <label>1帖の面積 (m²)<input type="number" min="0" step="any" required value={areaPerTatami} onChange={event => setAreaPerTatami(event.target.value)} /></label>
              <p>{compact ? '1帖＝1.62m²が目安です。地域差に応じて変更できます。' : '1帖＝1.62m²が目安です。地域や図面に合わせて変更できます。'}</p>
              {Number(tatami) > 0 && Number(areaPerTatami) > 0 && Number.isFinite(Number(tatami) * Number(areaPerTatami)) && <p>指定した部屋の目標面積：{Number((Number(tatami) * Number(areaPerTatami)).toFixed(4))} m²（概算）</p>}
            </> : <label>測った一辺の長さ (m)<input type="number" min="0.02" step="any" required value={length} onChange={event => setLength(event.target.value)} /></label>}
            <button className="sharing-button" disabled={measured == null}>サイズを合わせる</button>
          </form>
          <details><summary>サイズ補正の範囲</summary><p>{compact ? '幅・奥行き1〜100m、壁厚0.05〜1m。高さは変わりません。' : '幅・奥行きは1〜100m、壁厚は0.05〜1mです。高さは変更しません。'}</p></details>
          {undo && <button className="sharing-text-button" onClick={() => { setDraft(undo); setUndo(null); setError(''); setMessage('補正を取り消しました。'); }}>サイズ補正を取り消す</button>}
        </div>
      </div>
      <p>{compact ? '床は仮です。変換後に壁・床・扉・窓を確認・修正してください。' : '床は仮の長方形です。変換後に壁・床・扉・窓を確認・修正してください。'}</p>
      <button className="sharing-button primary" onClick={async event => {
        const panel = event.currentTarget.closest('details');
        if (await convertToDrawing(draft, image, { newDocument: newDocument.current })) {
          setError(''); setMessage('図面に変換しました。');
          panel.open = false;
        }
      }}>図面へ変換</button>
    </fieldset>}
  </details>;
}

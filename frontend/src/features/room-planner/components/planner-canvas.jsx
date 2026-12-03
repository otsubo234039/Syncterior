import React, { lazy, Suspense, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { walkingWorld, walkingStart } from '../utils/first-person';
import { floorPlanBounds } from '../utils/floor-plan';
import { planGridStep } from '../utils/plan-grid';
import { PlanView } from './plan-view';
import { CameraPanButtons } from './camera-pan-buttons';
import { ViewportLoading } from './viewport-loading';
import { ViewportErrorBoundary } from './viewport-error-boundary';
import { Grid3X3, Maximize2, Minimize2, Redo2, Ruler, Trash2, Undo2 } from 'lucide-react';
const PlannerViewport = lazy(() => import('./planner-viewport'));
export function PlannerCanvas({
  planKey,
  plan,
  items,
  selected,
  setSelected,
  moveItem,
  beginMoveHistory,
  finishMoveHistory,
  history,
  undo,
  redo,
  collaboration,
  showSizes,
  toggleSizes,
  showGrid,
  toggleGrid,
  removeSelected,
  editable = true,
  placementError = '',
  surfaces
}) {
  const [view, setView] = useState('3d');
  const [previewReady, setPreviewReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const wrapRef = useRef(null);
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrapRef.current);
    const onKeyDown = event => {
      if (event.key === 'Escape' && !document.fullscreenElement) setFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
  const toggleFullscreen = async () => {
    const element = wrapRef.current;
    if (!element) return;
    if (fullscreen) {
      if (document.fullscreenElement === element) {
        try { await document.exitFullscreen(); } catch { return; }
      }
      if (wrapRef.current === element) setFullscreen(false);
      return;
    }
    try {
      if (!element.requestFullscreen) throw new Error('fullscreen unavailable');
      await element.requestFullscreen();
    } catch {
      // Fullscreen APIを利用できない端末ではアプリ内で画面いっぱいに広げる。
      if (wrapRef.current === element) setFullscreen(true);
    }
  };
  const [pan, setPan] = useState({ direction: null, revision: 0, holding: false });
  const panCamera = useCallback((direction, holding) => setPan(previous => ({ direction, holding, revision: previous.revision + 1 })), []);
  const stopPan = useCallback(() => setPan(previous => previous.holding ? { ...previous, holding: false } : previous), []);
  const world = useMemo(() => walkingWorld(planKey, plan, items), [planKey,plan,items]);
  const start = useMemo(() => view === 'walk' ? walkingStart(world) : null, [world,view]);
  const exitWalking = useCallback(() => {
    setView('3d');
  }, []);
  const dimensions = planKey === 'custom' ? floorPlanBounds(plan) : plan;
  return <><div className="view-controls" role="group" aria-label="表示と視点">
    <button aria-pressed={view === 'plan'} onClick={() => setView('plan')}>平面図</button>
    <button aria-pressed={view === '3d'} onClick={() => setView('3d')}>3D</button>
    <button aria-pressed={view === 'walk'} onClick={() => setView('walk')}>一人称</button>
  </div>{view === 'walk' && !start && <p role="status">歩ける場所がありません。家具や床・壁を調整してください。</p>}<div className={`canvas-wrap${fullscreen ? ' canvas-expanded' : ''}`} ref={wrapRef} role="region" aria-label={view === 'plan' ? '部屋の平面プレビュー' : '部屋の3Dプレビュー'}>{view === 'plan' ? <PlanView planKey={planKey} plan={plan} items={items} selected={selected} setSelected={setSelected} moveItem={moveItem} onMoveStart={beginMoveHistory} onMoveEnd={finishMoveHistory} editable={editable} showGrid={showGrid} /> : <ViewportErrorBoundary onContinue={() => setView('plan')}><Suspense fallback={<ViewportLoading />}>
      <PlannerViewport onReadyChange={setPreviewReady} pan={pan} planKey={planKey} plan={plan} items={items} selected={selected} setSelected={setSelected} moveItem={moveItem} onMoveStart={beginMoveHistory} onMoveEnd={finishMoveHistory} editable={editable} walking={view === 'walk' && Boolean(start)} world={world} walkStart={start} onExitWalking={exitWalking} surfaces={surfaces} showGrid={showGrid} />
    </Suspense></ViewportErrorBoundary>}
    <div className="canvas-status">
      <div className="canvas-label"><span className="live-dot" /> {view === 'plan' ? `平面図・1目盛 ${planGridStep(plan)} m` : view === 'walk' ? '画面を選択 → WASD／矢印で移動・ドラッグで見回す・Escで終了' : '3D・ドラッグで視点を変更'}</div>
      {placementError && <p className="canvas-placement-error" role="alert">{placementError}</p>}
    </div>
    <div className="canvas-tools">
      <button title="元に戻す" aria-label="元に戻す" disabled={!editable || collaboration.status !== 'local' || !history.canUndo} className="tool" onClick={undo}><Undo2 size={17} /></button>
      <button title="やり直す" aria-label="やり直す" disabled={!editable || collaboration.status !== 'local' || !history.canRedo} className="tool" onClick={redo}><Redo2 size={17} /></button>
      <button title="寸法表示" aria-label="寸法表示" disabled={view !== 'plan' && !previewReady} aria-pressed={showSizes} className={showSizes ? 'tool active' : 'tool'} onClick={toggleSizes}><Ruler size={17} /></button>
      <button title="マス目表示" aria-label="マス目表示" disabled={view !== 'plan' && !previewReady} aria-pressed={showGrid} className={showGrid ? 'tool active' : 'tool'} onClick={toggleGrid}><Grid3X3 size={17} /></button>
      <button title="選択を削除" aria-label="選択を削除" disabled={!editable || !selected || (view !== 'plan' && !previewReady)} className="tool" onClick={removeSelected}><Trash2 size={17} /></button>
      <button title={fullscreen ? '全画面を終了' : '全画面表示'} aria-label={fullscreen ? '全画面を終了' : '全画面表示'} aria-pressed={fullscreen} className={fullscreen ? 'tool active' : 'tool'} onClick={toggleFullscreen}>{fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
    </div>
    {view === '3d' && previewReady && <CameraPanButtons onPan={panCamera} onStop={stopPan} />}
    {showSizes && <div className="dimension-tag width-tag">{dimensions.w.toFixed(1)} m</div>} {showSizes && <div className="dimension-tag depth-tag">{dimensions.d.toFixed(1)} m</div>}
    </div></>;
}

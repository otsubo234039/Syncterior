
import React, { lazy, Suspense, useState, useMemo, useCallback, useEffect, useId, useRef } from 'react';
import { NorthIndicator } from './north-indicator';
import { walkingWorld, walkingStart, walkingEyeHeight } from '../utils/first-person';
import { floorPlanBounds } from '../utils/floor-plan';
import { planGridStep } from '../utils/plan-grid';
import { outletReachExceeded } from '../utils/outlet-reach';
import { initialPlanView, MAX_PLAN_ZOOM, MIN_PLAN_ZOOM, zoomPlanView } from '../utils/plan-view-zoom';
import { PlanView } from './plan-view';
import { CameraPanButtons } from './camera-pan-buttons';
import { FirstPersonHeight } from './first-person-height';
import { FirstPersonTouchControls } from './first-person-touch-controls';
import { ViewportLoading } from './viewport-loading';
import { ViewportErrorBoundary } from './viewport-error-boundary';
import { Eye, Grid3X3, Maximize2, Minimize2, Redo2, Ruler, Tag, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';

const PlannerViewport = lazy(() => import('./planner-viewport'));
const ignoreSelection = () => {};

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
  readOnly = false,
  readOnlyWalk = false,
  initialView = '3d',
  enablePlanZoom = false,
  showPlanZoomControls = true,
  iconOnlyRoomName = false,
  onViewChange,
  placementError = '',
  surfaces,
  surfaceImages = {}
}) {
  const [view, setView] = useState(initialView);
  const [viewportMounted, setViewportMounted] = useState(initialView !== 'plan');
  const [walkMove, setWalkMove] = useState({ forward: 0, right: 0 });
  const [walkHeight, setWalkHeight] = useState(1.6);
  const [walkHeightOpen, setWalkHeightOpen] = useState(false);
  const [heightError, setHeightError] = useState('');
  const walkHeightPanelId = useId();
  const eyeHeight = walkingEyeHeight(plan, walkHeight);
  const rejectHeight = useCallback(height => {
    setWalkHeight(height); setHeightError('この位置では、その高さへ変更できません。');
  }, []);
  const [previewReady, setPreviewReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showRoomNames, setShowRoomNames] = useState(true);
  const [planView, setPlanView] = useState(initialPlanView);
  const [zoomAnchor, setZoomAnchor] = useState([0.5, 0.5]);
  const wrapRef = useRef(null), northArrow = useRef(null);

  useEffect(() => {
    setPlanView(initialPlanView);
    setZoomAnchor([0.5, 0.5]);
  }, [planKey, plan.w, plan.d]);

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
        try {
          await document.exitFullscreen();
        } catch {
          return;
        }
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

  const panCamera = useCallback(
    (direction, holding) =>
      setPan(previous => ({
        direction,
        holding,
        revision: previous.revision + 1
      })),
    []
  );

  const stopPan = useCallback(
    () =>
      setPan(previous =>
        previous.holding ? { ...previous, holding: false } : previous
      ),
    []
  );

  const selectedItem = items.find(entry => entry.id === selected);

  const outletWarning = selectedItem && outletReachExceeded(selectedItem, items)
    ? items.some(entry => entry.type === 'outlet')
      ? 'コンセントから離れているため、電源を接続できない可能性があります。'
      : 'コンセントがないため、電源を接続できない可能性があります。'
    : null;

  const world = useMemo(
    () => walkingWorld(planKey, plan, items),
    [planKey, plan, items]
  );

  const start = useMemo(
    () => view === 'walk' ? walkingStart(world) : null,
    [world, view]
  );

  const exitWalking = useCallback(() => {
    setWalkMove({ forward: 0, right: 0 });
    setWalkHeightOpen(false);
    setView('3d');
  }, []);

  useEffect(() => {
    onViewChange?.(view);
  }, [onViewChange, view]);

  const selectView = nextView => {
    if (nextView !== 'walk') {
      setWalkMove({ forward: 0, right: 0 });
      setWalkHeightOpen(false);
    }
    if (nextView !== 'plan') setViewportMounted(true);
    setHeightError('');
    setView(nextView);
  };

  const viewReadOnly = readOnly || (readOnlyWalk && view === 'walk');
  const canEdit = editable && !viewReadOnly;
  const dimensions = planKey === 'custom' ? floorPlanBounds(plan) : plan;

  const changePlanZoom = factor =>
    setPlanView(current =>
      zoomPlanView(current, current.zoom * factor, zoomAnchor)
    );

  return (
    <>
      <div className="view-controls" role="group" aria-label="表示と視点">
        <button
          aria-pressed={view === 'plan'}
          onClick={() => selectView('plan')}
        >
          平面図
        </button>
        <button
          aria-pressed={view === '3d'}
          onClick={() => selectView('3d')}
        >
          3D
        </button>
        <button
          aria-pressed={view === 'walk'}
          onClick={() => selectView('walk')}
        >
          一人称
        </button>
      </div>

      {view === 'walk' && !start && (
        <p role="status">
          歩ける場所がありません。家具や床・壁を調整してください。
        </p>
      )}

      <div
        className={`canvas-wrap${fullscreen ? ' canvas-expanded' : ''}`}
        ref={wrapRef}
        role="region"
        aria-label={
          view === 'plan' ? '部屋の平面プレビュー' : '部屋の3Dプレビュー'
        }
      >
        {view === 'plan' && (
          <PlanView
            planKey={planKey}
            plan={plan}
            items={items}
            selected={viewReadOnly ? null : selected}
            setSelected={viewReadOnly ? ignoreSelection : setSelected}
            moveItem={moveItem}
            onMoveStart={beginMoveHistory}
            onMoveEnd={finishMoveHistory}
            editable={canEdit}
            showGrid={showGrid}
            showRoomNames={showRoomNames}
            zoom={enablePlanZoom ? planView.zoom : 1}
            zoomFocus={
              enablePlanZoom
                ? [planView.focusX, planView.focusY]
                : undefined
            }
            onZoomAnchorChange={
              enablePlanZoom ? setZoomAnchor : undefined
            }
            onViewChange={enablePlanZoom ? setPlanView : undefined}
          />
        )}

        {viewportMounted && (
          <div
            className={`viewport-layer${view === 'plan' ? ' hidden' : ''}`}
            aria-hidden={view === 'plan'}
            aria-busy={!previewReady}
          >
            <ViewportErrorBoundary onContinue={() => selectView('plan')}>
              <Suspense fallback={<ViewportLoading />}>
                <PlannerViewport
                  northArrow={northArrow}
                  surfaceImages={surfaceImages}
                  eyeHeight={eyeHeight}
                  onHeightRejected={rejectHeight}
                  onReadyChange={setPreviewReady}
                  active={view !== 'plan'}
                  pan={pan}
                  planKey={planKey}
                  plan={plan}
                  items={items}
                  selected={viewReadOnly ? null : selected}
                  setSelected={viewReadOnly ? ignoreSelection : setSelected}
                  moveItem={moveItem}
                  onMoveStart={beginMoveHistory}
                  onMoveEnd={finishMoveHistory}
                  editable={canEdit}
                  walking={view === 'walk' && Boolean(start)}
                  walkMove={walkMove}
                  world={world}
                  walkStart={start}
                  onExitWalking={exitWalking}
                  surfaces={surfaces}
                  showGrid={showGrid}
                  showRoomNames={showRoomNames && view === '3d'}
                />
              </Suspense>
            </ViewportErrorBoundary>
          </div>
        )}

        <div className="canvas-status">
          <div className="canvas-label">
            <span className="live-dot" />
            <span className="canvas-help-text">{view === 'plan'
              ? `平面図・1目盛 ${planGridStep(plan)} m`
              : view === 'walk'
                ? viewReadOnly
                  ? '方向ボタンで移動・画面ドラッグで見回す'
                  : '画面を選択 → WASD／矢印で移動・ドラッグで見回す・Escで終了'
                : '3D・ドラッグで視点を変更'}</span>
          </div>

          {placementError && (
            <p className="canvas-placement-error" role="alert">
              {placementError}
            </p>
          )}

          <NorthIndicator key={view} bearing={plan.north} arrowRef={northArrow} className="north-view-indicator" />
          {outletWarning && (
            <p
              className="canvas-placement-error canvas-outlet-warning"
              role="status"
            >
              {outletWarning}
            </p>
          )}
        </div>

        <div className="canvas-tools">
          {!viewReadOnly && (
            <>
              <button
                title="元に戻す"
                aria-label="元に戻す"
                disabled={
                  !editable ||
                  collaboration.status !== 'local' ||
                  !history.canUndo
                }
                className="tool"
                onClick={undo}
              >
                <Undo2 size={17} />
              </button>

              <button
                title="やり直す"
                aria-label="やり直す"
                disabled={
                  !editable ||
                  collaboration.status !== 'local' ||
                  !history.canRedo
                }
                className="tool"
                onClick={redo}
              >
                <Redo2 size={17} />
              </button>
            </>
          )}

          <button
            title="寸法表示"
            aria-label="寸法表示"
            disabled={view !== 'plan' && !previewReady}
            aria-pressed={showSizes}
            className={showSizes ? 'tool active' : 'tool'}
            onClick={toggleSizes}
          >
            <Ruler size={17} />
          </button>

          <button
            title="マス目表示"
            aria-label="マス目表示"
            disabled={view !== 'plan' && !previewReady}
            aria-pressed={showGrid}
            className={showGrid ? 'tool active' : 'tool'}
            onClick={toggleGrid}
          >
            <Grid3X3 size={17} />
          </button>

          {planKey === 'custom' && (
            <button
              title="部屋名表示"
              aria-label="部屋名表示"
              aria-pressed={showRoomNames}
              className={`tool room-name-toggle${showRoomNames ? ' active' : ''}`}
              onClick={() =>
                setShowRoomNames(visible => !visible)
              }
            >
              <Tag size={15} />
              {!iconOnlyRoomName && '部屋名'}
            </button>
          )}

          {!viewReadOnly && (
            <button
              title="選択を削除"
              aria-label="選択を削除"
              disabled={
                !editable ||
                !selected ||
                (view !== 'plan' && !previewReady)
              }
              className="tool"
              onClick={removeSelected}
            >
              <Trash2 size={17} />
            </button>
          )}

          {showPlanZoomControls && enablePlanZoom && view === 'plan' && (
            <>
              <button
                title="タップ位置を中心に平面図を縮小"
                aria-label="平面図を縮小"
                disabled={planView.zoom <= MIN_PLAN_ZOOM}
                className="tool"
                onClick={() => changePlanZoom(1 / 1.25)}
              >
                <ZoomOut size={17} />
              </button>

              <button
                title="タップ位置を中心に平面図を拡大"
                aria-label="平面図を拡大"
                disabled={planView.zoom >= MAX_PLAN_ZOOM}
                className="tool"
                onClick={() => changePlanZoom(1.25)}
              >
                <ZoomIn size={17} />
              </button>
            </>
          )}

          <button
            title={fullscreen ? '全画面を終了' : '全画面表示'}
            aria-label={fullscreen ? '全画面を終了' : '全画面表示'}
            aria-pressed={fullscreen}
            className={fullscreen ? 'tool active' : 'tool'}
            onClick={toggleFullscreen}
          >
            {fullscreen
              ? <Minimize2 size={17} />
              : <Maximize2 size={17} />}
          </button>
          {readOnlyWalk && view === 'walk' && start && (
            <button
              type="button"
              title={walkHeightOpen ? '目線調整を閉じる' : '目線調整を開く'}
              aria-label={walkHeightOpen ? '目線調整を閉じる' : '目線調整を開く'}
              aria-expanded={walkHeightOpen}
              aria-controls={walkHeightPanelId}
              className={walkHeightOpen ? 'tool active' : 'tool'}
              onClick={() => setWalkHeightOpen(open => !open)}
            >
              <Eye size={17} aria-hidden="true" />
            </button>
          )}
        </div>

        {view === '3d' && previewReady && (
          <CameraPanButtons onPan={panCamera} onStop={stopPan} />
        )}

        {view === 'walk' && start && (!readOnlyWalk || walkHeightOpen) && <FirstPersonHeight id={walkHeightPanelId} plan={plan} height={eyeHeight} defaultHeight={world.eye} disabled={!previewReady}
          error={heightError} onChange={height => { setHeightError(''); setWalkHeight(height); }} />}
        {viewReadOnly && view === 'walk' && start && (
          <FirstPersonTouchControls onMoveChange={setWalkMove} />
        )}

        {showSizes && (
          <div className="dimension-tag width-tag">
            {dimensions.w.toFixed(1)} m
          </div>
        )}

        {showSizes && (
          <div className="dimension-tag depth-tag">
            {dimensions.d.toFixed(1)} m
          </div>
        )}
      </div>
    </>
  );
}

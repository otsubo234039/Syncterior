
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Menu, StickyNote, X } from 'lucide-react';
import { useRoomPlanner } from '../hooks/use-room-planner';
import { PlannerCanvas } from './planner-canvas';
import { PlannerSidebar } from './planner-sidebar';
import { FurnitureProperties } from './furniture-properties';
import { DrawingWorkspace } from './drawing-workspace';
import { RoomSharing } from './room-sharing';
import { RoomMemo } from './room-memo';
import { hasImportedFurniture } from '../utils/imported-furniture';
import { ChangeConfirmation } from './change-confirmation';
import './mobile-room-planner.css';

export function MobileRoomPlanner({
  generateFurnitureModel = null,
  layoutRepository = null,
  headerSlot = null,
  onLeaveGuardChange = null,
  accountReady,
  user,
  signingOut,
  signOutError,
  onSignOut
}) {
  const planner = useRoomPlanner({
    generateFurnitureModel,
    layoutRepository,
    onLeaveGuardChange,
    initialWorkspaceMode: 'drawing'
  });

  const [canvasView, setCanvasView] = useState('plan');
  const [menuOpen, setMenuOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);

  const menuRoot = useRef(null);
  const menuToggle = useRef(null);
  const memoInput = useRef(null);
  const plannerRoot = useRef(null);

  const {
    plan,
    items,
    editable,
    collaboration,
    shareRoom,
    shareUrl,
    reconnect,
    leaveRoom
  } = planner;

  const totalArea = (plan.area ?? plan.w * plan.d).toFixed(1);

  const drawingMode =
    planner.workspaceMode === 'drawing' &&
    collaboration.status === 'local';

  useEffect(() => {
    if (!menuOpen) return undefined;

    const closeOutside = event => {
      if (!menuRoot.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const closeOnEscape = event => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuToggle.current?.focus();
    };

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!memoOpen) return undefined;

    memoInput.current?.focus();

    const closeOnEscape = event => {
      if (event.key !== 'Escape') return;
      setMemoOpen(false);
      menuToggle.current?.focus();
    };

    document.addEventListener('keydown', closeOnEscape);

    return () =>
      document.removeEventListener('keydown', closeOnEscape);
  }, [memoOpen]);

  useEffect(() => {
    if (!drawingMode) return undefined;
    const closeDisclosuresOutside = event => {
      for (const disclosure of plannerRoot.current?.querySelectorAll('details[open]') ?? []) {
        if (!disclosure.contains(event.target)) disclosure.open = false;
      }
    };
    document.addEventListener('pointerdown', closeDisclosuresOutside, true);
    return () => document.removeEventListener('pointerdown', closeDisclosuresOutside, true);
  }, [drawingMode]);

  async function selectWorkspaceMode(mode) {
    const changed = await (
      mode === 'layout'
        ? planner.enterLayout()
        : planner.enterDrawing()
    );

    if (changed) setMenuOpen(false);
  }

  function closeMemo() {
    setMemoOpen(false);
    menuToggle.current?.focus();
  }

  return (
    <div
      ref={plannerRoot}
      className={`mobile-room-planner${drawingMode ? ' is-drawing-mode' : ''}`}
    >
      <ChangeConfirmation confirmation={planner.confirmation} />

      {headerSlot && createPortal(
        <nav
          className="mobile-planner-toolbar"
          aria-label="スマホ版メニュー"
        >
          <div className="mobile-planner-current">
            <strong>
              {drawingMode ? '図面モード' : '家具配置'}
            </strong>

            {!drawingMode && (
              <span>
                {canvasView === 'plan'
                  ? '平面図編集'
                  : canvasView === 'walk'
                    ? '一人称・閲覧'
                    : '3D・閲覧'}
              </span>
            )}
          </div>

          <div className="mobile-menu-root" ref={menuRoot}>
            <button
              ref={menuToggle}
              type="button"
              className="mobile-menu-toggle"
              aria-label={
                menuOpen ? 'メニューを閉じる' : 'メニューを開く'
              }
              aria-expanded={menuOpen}
              aria-controls="mobile-planner-menu"
              onClick={() => {
                if (!menuOpen) setMemoOpen(false);
                setMenuOpen(open => !open);
              }}
            >
              {menuOpen
                ? <X size={20} aria-hidden="true" />
                : <Menu size={20} aria-hidden="true" />}
              <span>メニュー</span>
            </button>

            {menuOpen && (
              <div
                id="mobile-planner-menu"
                className="mobile-menu-panel"
              >
                <span className="mobile-menu-heading">
                  作業モード
                </span>

                <div
                  className="mobile-menu-modes"
                  role="group"
                  aria-label="作業モード"
                >
                  <button
                    className="workspace-mode-button"
                    aria-pressed={drawingMode}
                    disabled={collaboration.status !== 'local'}
                    onClick={() => selectWorkspaceMode('drawing')}
                  >
                    図面モード
                  </button>

                  <button
                    className="workspace-mode-button"
                    aria-pressed={!drawingMode}
                    onClick={() => selectWorkspaceMode('layout')}
                  >
                    3D・家具配置
                  </button>
                </div>

                <button
                  type="button"
                  className="mobile-menu-memo-button"
                  aria-haspopup="dialog"
                  aria-controls="mobile-room-memo"
                  onClick={() => {
                    setMenuOpen(false);
                    setMemoOpen(true);
                  }}
                >
                  <span>メモ</span>
                </button>

                {!drawingMode && (
                  <section
                    className="mobile-menu-sharing"
                    aria-labelledby="mobile-menu-sharing-title"
                  >
                    <h2
                      id="mobile-menu-sharing-title"
                      className="mobile-menu-heading"
                    >
                      共有
                    </h2>

                    <RoomSharing
                      collaboration={collaboration}
                      shareRoom={shareRoom}
                      shareUrl={shareUrl}
                      reconnect={reconnect}
                      leaveRoom={leaveRoom}
                      custom={Boolean(planner.customPlan)}
                      models={hasImportedFurniture(collaboration.room)}
                    />
                  </section>
                )}

                {accountReady && (
                  <div className="mobile-menu-auth">
                    {signOutError && (
                      <p
                        role="alert"
                        className="mobile-menu-auth-error"
                      >
                        {signOutError}
                      </p>
                    )}

                    {user ? (
                      <button
                        type="button"
                        className="mobile-menu-auth-action"
                        onClick={onSignOut}
                        disabled={signingOut}
                      >
                        {signingOut ? 'ログアウト中…' : 'ログアウト'}
                      </button>
                    ) : (
                      <a
                        className="mobile-menu-auth-action"
                        href="/login"
                      >
                        ログイン
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>,
        headerSlot
      )}

      {memoOpen && (
        <aside
          id="mobile-room-memo"
          className="mobile-room-memo-popover"
          role="dialog"
          aria-modal="false"
          aria-labelledby="mobile-room-memo-title"
        >
          <div className="mobile-room-memo-header">
            <h2 id="mobile-room-memo-title">部屋のメモ</h2>

            <button
              type="button"
              className="mobile-room-memo-close"
              aria-label="部屋のメモを閉じる"
              onClick={closeMemo}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <RoomMemo
            memo={planner.memo}
            setMemo={planner.setMemo}
            collaboration={collaboration}
            editable={editable}
            textareaRef={memoInput}
          />
        </aside>
      )}

      {drawingMode ? (
        <DrawingWorkspace planner={planner} noticeNearEditor collapsibleDisplaySettings />
      ) : (
        <section className="workspace">
          {!collaboration.loaded ? (
            <div className="shared-room-placeholder" role="status">
              <h1>
                {collaboration.status === 'error'
                  ? '共有された部屋を開けませんでした'
                  : '共有された部屋を読み込んでいます…'}
              </h1>

              <button
                className="sharing-button"
                onClick={leaveRoom}
              >
                個人編集に戻る
              </button>
            </div>
          ) : (
            <>
              <div className="workspace-top">
                <div className="mobile-room-title">
                  <h1>{plan.name}</h1>

                  <span className="mobile-room-area">
                    <span>面積</span>
                    {totalArea}
                    <small>m²</small>
                  </span>
                </div>
              </div>

              <PlannerCanvas
                {...planner}
                readOnlyWalk
                initialView="plan"
                enablePlanZoom
                showPlanZoomControls={false}
                iconOnlyRoomName
                onViewChange={setCanvasView}
              />

              {canvasView !== 'walk' && (
                <>
                  {planner.active && (
                    <section
                      className="mobile-furniture-properties"
                      aria-label="選択中の家具"
                    >
                      <FurnitureProperties
                        active={planner.active}
                        items={items}
                        plan={plan}
                        duplicateSelected={planner.duplicateSelected}
                        canDuplicate={items.length < 200}
                        rotate={planner.rotate}
                        update={planner.update}
                        beginColorChange={planner.beginColorChange}
                        finishColorChange={planner.finishColorHistory}
                        editable={editable}
                        canResize={collaboration.status === 'local'}
                      />
                    </section>
                  )}

                  <PlannerSidebar
                    catalogOnly
                    planKey={planner.planKey}
                    changePlan={planner.changePlan}
                    addItem={planner.addItem}
                    items={items}
                    selected={planner.selected}
                    setSelected={planner.setSelected}
                    removeItem={planner.removeItem}
                    editable={editable}
                    canAdd={items.length < 200}
                    custom={Boolean(planner.customPlan)}
                    surfaces={planner.surfaces}
                    textureImport={planner.textureImport}
                    surfaceImageError={planner.surfaceImageError}
                    mobileSurfaceOrder
                    changeSurface={planner.changeSurface}
                    surfaceRooms={planner.plan.annotations?.rooms ?? []}
                    changeRoomSurface={planner.changeRoomSurface}
                    wallConvertible={
                      collaboration.status === 'local' &&
                      !planner.customPlan
                    }
                  />
                </>
              )}

              <div className="workspace-bottom">
                <div className="hint">
                  {canvasView === 'plan'
                    ? '2本指で拡大・縮小し、空いている場所を1本指でドラッグして移動できます。家具の追加・選択・移動もできます。'
                    : canvasView === '3d'
                      ? 'カタログから家具を追加できます。家具をタップして選択し、ドラッグで移動できます。'
                      : '一人称は閲覧専用です。画面ドラッグで見回し、方向ボタンで移動します。'}
                </div>

                {collaboration.status !== 'local' && (
                  <div
                    className="history-controls"
                    role="group"
                    aria-label="操作履歴"
                  >
                    <span role="status">
                      共同編集中の操作履歴は未対応です。他の参加者の変更を巻き戻すことはできません。
                    </span>
                  </div>
                )}

                <div className="controls-hint">
                  {canvasView === 'plan'
                    ? (
                      <>
                        <span>家具をドラッグ：移動</span>
                        <span>選択後：回転・数値変更</span>
                      </>
                    )
                    : canvasView === '3d'
                      ? (
                        <>
                          <span>家具をタップ・ドラッグ：選択・移動</span>
                          <span>空いた場所をドラッグ：視点変更</span>
                          <span>ピンチ：拡大・縮小</span>
                        </>
                      )
                      : (
                      <>
                        <span>画面ドラッグ：見回す</span>
                        <span>方向ボタン：移動</span>
                      </>
                      )}
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

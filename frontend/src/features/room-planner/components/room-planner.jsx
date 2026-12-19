import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRoomPlanner } from '../hooks/use-room-planner';
import { SavedLayouts } from './saved-layouts';
import { PlannerSidebar } from './planner-sidebar';
import { PlannerCanvas } from './planner-canvas';
import { FurnitureProperties } from './furniture-properties';
import { DrawingWorkspace } from './drawing-workspace';
import { RoomSharing } from './room-sharing';
import { FurnitureImporter } from './furniture-importer';
import { FurnitureGenerator } from './furniture-generator';
import { RoomMemo } from './room-memo';
import { hasImportedFurniture } from '../utils/imported-furniture';
import { ChangeConfirmation } from './change-confirmation';

export function RoomPlanner({ generateFurnitureModel = null, layoutRepository = null, onLeaveGuardChange = null }) {
  const planner = useRoomPlanner({ generateFurnitureModel, layoutRepository, onLeaveGuardChange });
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = React.useState(false);
  const { plan, items, planKey, changePlan, addItem, active, rotate, update, removeItem, editable,
    collaboration, shareRoom, shareUrl, reconnect, leaveRoom } = planner;

  const drawingMode = planner.workspaceMode === 'drawing' && collaboration.status === 'local';
  const layoutClassName = ['layout-workspace', sidebarCollapsed && 'is-sidebar-collapsed',
    inspectorCollapsed && 'is-inspector-collapsed'].filter(Boolean).join(' ');
  return <div className={`room-planner ${drawingMode ? 'drawing-mode' : layoutClassName}`}>
    <ChangeConfirmation confirmation={planner.confirmation} />
    <nav className="workspace-modes" aria-label="作業モード">
      <button className="workspace-mode-button" aria-pressed={drawingMode} disabled={collaboration.status !== 'local'} onClick={planner.enterDrawing}>図面モード</button>
      <button className="workspace-mode-button" aria-pressed={!drawingMode} onClick={planner.enterLayout}>3D・家具配置</button>
      {!drawingMode && <RoomSharing collaboration={collaboration} shareRoom={shareRoom} shareUrl={shareUrl}
        reconnect={reconnect} leaveRoom={leaveRoom} custom={Boolean(planner.customPlan)} models={hasImportedFurniture(collaboration.room)} />}
    </nav>
    {drawingMode ? <DrawingWorkspace planner={planner} /> : <>
      <PlannerSidebar plan={plan} planKey={planKey} changePlan={changePlan} addItem={addItem}
        collapsible collapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed(value => !value)}
        editable={editable} canAdd={items.length < 200}
        surfaces={planner.surfaces} changeSurface={planner.changeSurface}
        textureImport={planner.textureImport} surfaceImageError={planner.surfaceImageError}
        surfaceRooms={planner.customPlan?.annotations?.rooms ?? []} changeRoomSurface={planner.changeRoomSurface}
        items={items} selected={planner.selected} setSelected={planner.setSelected} removeItem={removeItem}>
        {collaboration.status === 'local' && <div className="local-save-bar" role="region" aria-label="個人配置の保存">
          <p role="status">{planner.localSave.error || planner.localSave.message}</p>
          <button className="sharing-text-button" onClick={planner.clearLocalSave}>保存した個人配置を消去</button>
        </div>}
        {collaboration.status === 'local' && <>
          <FurnitureGenerator generation={planner.furnitureGeneration} canAdd={items.length < 200} importing={planner.furnitureImport.busy} />
          <FurnitureImporter state={planner.furnitureImport} readFile={planner.readFurnitureFile}
            update={planner.updateFurnitureDraft} confirm={planner.importFurniture} cancel={planner.cancelFurnitureImport}
            generationBusy={planner.furnitureGeneration.state.busy} canAdd={items.length < 200} />
        </>}
      </PlannerSidebar>
      <section className="workspace">
        <div className="scene-workspace">
          {!collaboration.loaded ? <div className="shared-room-placeholder" role="status">
            <h1>{collaboration.status === 'error' ? '共有された部屋を開けませんでした' : '共有された部屋を読み込んでいます…'}</h1>
            <button className="sharing-button" onClick={leaveRoom}>個人編集に戻る</button>
          </div> : <>
            <div className="workspace-top">
              <div><h1>{plan.name}</h1>{plan.desc && <p>{plan.desc}</p>}</div>
              <div className="workspace-top-actions">
                {collaboration.status === 'local' && <SavedLayouts library={planner.savedLayouts} />}
              </div>
            </div>
            <PlannerCanvas {...planner} enablePlanZoom />
            <div className="workspace-bottom">
              <div className="hint">{planner.customPlan ? null : editable ? '家具をクリックして選択、ドラッグして配置を調整' : '接続が戻るまで配置の編集を一時停止しています'}</div>
              {collaboration.status !== 'local' && <div className="history-controls" role="group" aria-label="操作履歴">
                <span role="status">共同編集中の操作履歴は未対応です。他の参加者の変更を巻き戻すことはできません。</span>
              </div>}
              <div className="controls-hint"><span>左ドラッグ：回転</span><span>ホイール押し込み：移動</span><span>スクロール：ズーム</span></div>
            </div>
          </>}
        </div>
        {collaboration.loaded && <aside className={`furniture-inspector${inspectorCollapsed ? ' is-collapsed' : ''}`} aria-label="家具の編集">
          <button type="button" className="panel-collapse-toggle inspector-panel-toggle"
            aria-label={inspectorCollapsed ? '家具の編集を開く' : '家具の編集を閉じる'}
            aria-expanded={!inspectorCollapsed} aria-controls="furniture-inspector-content"
            onClick={() => setInspectorCollapsed(value => !value)}>
            {inspectorCollapsed ? <ChevronLeft size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
          </button>
          <div id="furniture-inspector-content" className="furniture-inspector-content" aria-hidden={inspectorCollapsed}>
            <FurnitureProperties active={active} items={items} plan={plan} rotate={rotate} update={update}
              duplicateSelected={planner.duplicateSelected} canDuplicate={items.length < 200}
              beginColorChange={planner.beginColorChange} finishColorChange={planner.finishColorHistory}
              editable={editable} canResize={collaboration.status === 'local'} />
            <RoomMemo memo={planner.memo} setMemo={planner.setMemo} collaboration={collaboration} editable={editable} />
          </div>
        </aside>}
      </section>
    </>}
  </div>;
}

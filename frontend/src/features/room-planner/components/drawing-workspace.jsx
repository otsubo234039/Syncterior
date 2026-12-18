import React, { useEffect, useRef, useState } from 'react';
import { SurfaceControls } from './surface-controls';
import { FloorPlanEditor } from './floor-plan-editor';
import { FloorPlanImporter } from './floor-plan-importer';
import { restoreDrawingImage } from '../utils/drawing-image';
import { decodeDrawingDocument, encodeDrawing, newDrawing, MAX_DRAWING_FILE_SIZE } from '../utils/drawing-document';

export function DrawingWorkspace({ planner, noticeNearEditor = false, collapsibleDisplaySettings = false }) {
  const { drawing, drawingDirty, savedDrawing, savedDrawingId, savedDrawingImage, drawingNotice, replaceDrawing, saveDrawing, generateFromDrawing } = planner;
  const [error, setError] = useState('');
  const [sourceMode, setSourceMode] = useState('all');
  const fileRequest = useRef(0), tools = useRef(null), sourceButton = useRef(null), cancelEdit = useRef(null);
  const closeTools = () => { tools.current.open = false; setSourceMode('all'); (sourceButton.current ?? tools.current.querySelector('summary')).focus(); };
  const openSource = (event, selector) => {
    sourceButton.current = event.currentTarget;
    setSourceMode(selector === '.drawing-new' ? 'new' : 'import');
    tools.current.open = true;
    const panel = tools.current.querySelector(selector);
    for (const detail of tools.current.querySelectorAll('.drawing-new, .floor-import')) detail.open = detail === panel;
    if (panel) { panel.open = true; panel.querySelector('input')?.focus(); }
  };
  useEffect(() => () => { fileRequest.current++; }, []);
  const replace = async (plan, image = null, options) => {
    cancelEdit.current?.();
    const ticket = ++fileRequest.current;
    const replaced = await replaceDrawing(plan, image, { ...options, isCurrent: () => ticket === fileRequest.current });
    if (replaced) { setError(''); closeTools(); }
    return replaced;
  };
  const exportFile = () => {
    try {
      const blob = new Blob([encodeDrawing(drawing.plan, drawing.drawingId, drawing.image)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = 'room-plan.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (cause) { setError(cause.message); }
  };
  const localError = drawingDirty ? planner.localSave.error : '';
  const notice = error || drawingNotice.error || localError
    ? { error: true, message: error || drawingNotice.error || localError }
    : drawingNotice.message ? { error: false, message: drawingNotice.message } : null;
  return <section className="drawing-workspace" aria-label="図面モード" onKeyDown={event => { if (event.key === 'Escape' && tools.current.open) { event.preventDefault(); closeTools(); } }}>
    <div className="workspace-top"><div>
      <h1>図面モード</h1></div>
      <span className="drawing-state" role="status">{drawingDirty ? '未保存' : '保存済み'}</span>
      <div className="drawing-source-actions" role="group" aria-label="図面の作成と取り込み">
        <button type="button" className="sharing-button" onClick={event => openSource(event, '.drawing-new')}>新しい図面を作成</button>
        <button type="button" className="sharing-button" onClick={event => openSource(event, '.floor-import')}>画像から取り込む</button>
      </div>
    </div>
    <details className="drawing-source-tools" ref={tools}><summary onClick={event => { sourceButton.current = event.currentTarget; setSourceMode('all'); }}>図面ファイル・保存図面</summary>
    <div className="drawing-source-panel" data-source-mode={sourceMode}>
    <button type="button" className="sharing-button drawing-source-close" onClick={closeTools}>閉じる</button>
    <div className="drawing-file-actions">
      <button className="sharing-button" disabled={!savedDrawing} onClick={() => replace(savedDrawing, savedDrawingImage, { drawingId: savedDrawingId })}>保存した図面を開く</button>
      <label className="drawing-file-label">図面ファイルを開く<input type="file" accept="application/json,.json" onChange={async event => {
        const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
        const ticket = ++fileRequest.current;
        try {
          if (file.size > MAX_DRAWING_FILE_SIZE) throw new Error('図面ファイルは7MB以下を選択してください。');
          const { plan, drawingId, image } = decodeDrawingDocument(await file.text());
          const restoredImage = image ? await restoreDrawingImage(image) : null;
          if (ticket === fileRequest.current) replace(plan, restoredImage, { drawingId });
        } catch (cause) { if (ticket === fileRequest.current) setError(cause.message); }
      }} /></label>
      <button className="sharing-button" disabled={!drawing.plan} onClick={exportFile}>図面を書き出す</button>
    </div>
    <details className="drawing-new"><summary onClick={event => { if (collapsibleDisplaySettings) event.preventDefault(); }}>新規作成</summary>
      <form className="drawing-metadata" onSubmit={async event => {
        event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
        const plan = newDrawing({ name: String(fields.get('name')).trim(), w: Number(fields.get('w')), d: Number(fields.get('d')), h: Number(fields.get('h')) });
        if (!plan) { setError('図面名と寸法を確認してください。'); return; }
        if (await replace(plan)) form.closest('details').open = false;
      }}>
        <label>図面名<input name="name" defaultValue="新しい図面" maxLength={80} required /></label>
        <label>図面の幅 (m)<input name="w" type="number" defaultValue="8" min="1" max="100" step="any" required /></label>
        <label>図面の奥行き (m)<input name="d" type="number" defaultValue="6" min="1" max="100" step="any" required /></label>
        <label>壁の高さ (m)<input name="h" type="number" defaultValue="2.5" min=".5" max="10" step="any" required /></label>
        <button type="submit" className="sharing-button">新規作成</button>
      </form>
    </details>
    <FloorPlanImporter customPlan={drawing.plan} sourceImage={drawing.image} generation={drawing.generation} importing={drawing.importing} convertToDrawing={replace}
      onImageRequest={() => ++fileRequest.current}
      isImageRequestCurrent={ticket => ticket === fileRequest.current}
      onSelectionChange={planner.setImageSelectionPending}
      onImageAnalyzed={planner.roomNameIndex.start}
      onNewImage={ticket => { if (ticket !== fileRequest.current) return false; setError(''); return planner.startDrawingImport(() => ticket === fileRequest.current); }}
      compact={collapsibleDisplaySettings} />
    </div></details>
    {!(noticeNearEditor && drawing.plan) && <div className="drawing-notice" aria-live="polite">
      {notice?.error ? <p role="alert" className="floor-error">{notice.message}</p> : notice && <p role="status">{notice.message}</p>}
    </div>}
    {drawing.plan ? <FloorPlanEditor key={`${drawing.generation}:${drawing.historyBoundary ?? 0}`} plan={drawing.plan} image={drawing.image} cancelEdit={cancelEdit} imageImporting={drawing.importing} ocr={planner.roomNameIndex}
      surfaceControls={<SurfaceControls compact surfaces={planner.surfaces} changeSurface={planner.changeSurface}
        surfaceRooms={drawing.plan.annotations?.rooms ?? []} changeRoomSurface={planner.changeRoomSurface}
        textureImport={planner.textureImport} surfaceImageError={planner.surfaceImageError} editable={planner.editable} />}
      onMetadataChange={planner.markDrawingMetadataDirty} metadataDraft={drawing.metadataDraft}
      inlineNotice={noticeNearEditor} workspaceNotice={noticeNearEditor ? notice : null} collapsibleDisplaySettings={collapsibleDisplaySettings}
      onChange={(value, options) => planner.updateDrawing(value, drawing.generation, options)} onApply={value => {
        const saved = saveDrawing(value); if (saved) setError(''); return saved;
      }} onPreview={generateFromDrawing} />
      : <p role="status">画像の取り込み後、「図面へ変換」で編集を始められます。</p>}
  </section>;
}

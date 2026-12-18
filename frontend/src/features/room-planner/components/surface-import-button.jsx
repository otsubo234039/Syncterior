import React, { useEffect, useRef } from 'react';
import { Upload, X } from 'lucide-react';

export function SurfaceImportButton({ kind, roomId, state, disabled }) {
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), [roomId]);
  const label = `${kind === 'floor' ? '床' : '壁'}の画像を取り込む`;
  return <div className="surface-import-action">
    <label className={`sharing-button surface-import-label${disabled || state.busy ? ' is-disabled' : ''}`}>
      <Upload size={15} aria-hidden="true" /><span>{kind === 'floor' ? '床' : '壁'}の画像を取り込む</span>
      <input className="surface-file-input" type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} disabled={disabled || state.busy}
        onChange={event => {
          const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
          request.current?.abort(); const controller = new AbortController(); request.current = controller;
          void state.importTexture(file, kind, roomId, controller.signal);
        }} />
    </label>
    {state.busy && <button type="button" className="sharing-text-button" aria-label="素材の取り込みを中止" title="素材の取り込みを中止" onClick={state.cancel}><X size={15} /></button>}
  </div>;
}

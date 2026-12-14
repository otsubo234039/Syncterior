import React, { useEffect, useRef, useSyncExternalStore } from 'react';

export function ChangeConfirmation({ confirmation }) {
  const dialog = useRef(null);
  const cancelButton = useRef(null);
  const details = useSyncExternalStore(confirmation.subscribe, confirmation.getSnapshot);
  useEffect(() => {
    if (!details) return;
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    cancelButton.current.focus();
    return () => {
      element.close();
      if (previous?.isConnected) previous.focus();
    };
  }, [details]);
  if (!details) return null;
  return <dialog ref={dialog} className="change-confirmation" aria-labelledby="change-confirmation-title"
    aria-describedby="change-confirmation-description"
    onCancel={event => { event.preventDefault(); confirmation.cancel(); }}>
    <h2 id="change-confirmation-title">{details.title}</h2>
    <p id="change-confirmation-description">{details.message}</p>
    <div className="change-confirmation-actions">
      <button ref={cancelButton} className="sharing-button" onClick={confirmation.cancel}>キャンセル</button>
      <button className="sharing-button primary" onClick={confirmation.confirm}>{details.confirmLabel}</button>
    </div>
  </dialog>;
}

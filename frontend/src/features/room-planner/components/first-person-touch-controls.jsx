import React, { useEffect, useRef } from 'react';
import './first-person-touch-controls.css';

const controls = [
  ['forward', '↑', '前へ移動'],
  ['left', '←', '左へ移動'],
  ['back', '↓', '後ろへ移動'],
  ['right', '→', '右へ移動'],
];

export function FirstPersonTouchControls({ onMoveChange }) {
  const active = useRef(new Map());
  const callback = useRef(onMoveChange);
  useEffect(() => { callback.current = onMoveChange; }, [onMoveChange]);

  function publish() {
    const directions = new Set(active.current.values());
    callback.current({
      forward: Number(directions.has('forward')) - Number(directions.has('back')),
      right: Number(directions.has('right')) - Number(directions.has('left')),
    });
  }
  function start(direction, event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current.set(event.pointerId, direction);
    publish();
  }
  function stop(event) {
    if (!active.current.delete(event.pointerId)) return;
    publish();
  }
  function stopAll() {
    if (!active.current.size) return;
    active.current.clear();
    publish();
  }

  useEffect(() => {
    const doc = document, win = doc.defaultView;
    win.addEventListener('blur', stopAll);
    doc.addEventListener('visibilitychange', stopAll);
    return () => {
      win.removeEventListener('blur', stopAll);
      doc.removeEventListener('visibilitychange', stopAll);
      active.current.clear();
      callback.current({ forward: 0, right: 0 });
    };
  }, []);

  return <div className="first-person-touch-controls" role="group" aria-label="一人称の移動">
    {controls.map(([direction, symbol, label]) => <button key={direction} className={`first-person-move-${direction}`} type="button"
      aria-label={label} onPointerDown={event => start(direction, event)}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
      >{symbol}</button>)}
  </div>;
}

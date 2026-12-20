import React, { useEffect, useId, useRef, useState } from 'react';
import { Compass, Trash2 } from 'lucide-react';
import { bearingFromPoint, normalizeBearing } from '../utils/north-direction';
import { NorthIndicator } from './north-indicator';

export function NorthEditor({ north, onChange, compact = false }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(north), [position, setPosition] = useState({});
  const id = useId(), root = useRef(null), button = useRef(null), drag = useRef(null), value = useRef(draft);
  value.current = draft;
  const release = (cancel = true) => {
    const active = drag.current; drag.current = null;
    if (!active) return;
    if (cancel) setDraft(active.before);
    else if (value.current !== undefined) onChange(value.current);
    if (active.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
  };
  const releaseRef = useRef(release); releaseRef.current = release;
  const close = () => { releaseRef.current(true); setOpen(false); button.current?.focus(); };
  useEffect(() => { releaseRef.current(true); setDraft(north); }, [north]);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) close(); };
    const blur = () => releaseRef.current(true);
    const visibility = () => { if (document.hidden) blur(); };
    document.addEventListener('pointerdown', outside); window.addEventListener('blur', blur); document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', visibility); releaseRef.current(true); };
  }, [open]);
  const point = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    return bearingFromPoint((event.clientX - rect.left) / rect.width * 100 - 50, (event.clientY - rect.top) / rect.height * 100 - 50);
  };
  const preview = next => { if (next !== null) { value.current = next; setDraft(next); } };
  return <div className="north-editor" ref={root} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    <button type="button" ref={button} className={`north-toggle${north !== undefined ? ' is-set' : ''}`} aria-label="方位を設定" title="方位を設定" aria-expanded={open} aria-controls={id}
      onClick={() => {
        releaseRef.current(true);
        if (!compact) {
          const box = button.current.getBoundingClientRect();
          setPosition({ left: Math.max(8, Math.min(window.innerWidth - 184, box.left)),
            top: Math.max(8, Math.min(window.innerHeight - 230, box.bottom + 6)) });
        }
        setOpen(previous => !previous);
      }}><Compass size={17} /><span>方位</span></button>
    {open && <div id={id} style={compact ? undefined : position} className={`north-popover${compact ? ' north-popover-bottom' : ''}`} role="region" aria-label="北の方向の設定">
      <div className={`north-dial${draft === undefined ? ' is-unset' : ''}`} role="slider" tabIndex={0} aria-label="北の方向" aria-valuemin={0} aria-valuemax={359}
        aria-valuenow={draft ?? 0} aria-valuetext={draft === undefined ? '未設定' : `${draft}度`} onKeyDown={event => {
          const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
          if (step) { event.preventDefault(); event.stopPropagation(); release(true); const next = normalizeBearing((draft ?? 0) + step * (event.shiftKey ? 15 : 1)); preview(next); onChange(next); }
        }}
        onPointerDown={event => {
          if (event.button !== 0 || drag.current) return;
          event.preventDefault(); drag.current = { node: event.currentTarget, pointerId: event.pointerId, before: north };
          event.currentTarget.setPointerCapture(event.pointerId); preview(point(event));
        }} onPointerMove={event => { if (drag.current?.pointerId === event.pointerId) preview(point(event)); }}
        onPointerUp={event => { if (drag.current?.pointerId === event.pointerId) release(false); }}
        onPointerCancel={() => release(true)} onLostPointerCapture={() => { if (drag.current) release(true); }}>
        <NorthIndicator bearing={draft ?? 0} />
      </div>
      <div className="north-value"><output aria-label="北の方向の角度">{draft === undefined ? '—' : `${draft}°`}</output>
        <button type="button" className="sharing-text-button" aria-label="方位の記録を消す" title="方位の記録を消す" disabled={north === undefined} onClick={() => { release(true); onChange(null); }}><Trash2 size={16} /></button>
      </div>
    </div>}
  </div>;
}

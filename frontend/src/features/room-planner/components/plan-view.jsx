import React, { useEffect, useRef } from 'react';
import { PlanGrid } from './plan-grid';
import { roomLabelPoint } from '../utils/drawing-annotations';
import { panPlanView, zoomPlanView } from '../utils/plan-view-zoom';

// SVGのY軸をワールドのZ軸に合わせる。Three.jsのY回転は図面では逆向き。
export function PlanView({ planKey, plan, items, selected, setSelected, moveItem, onMoveStart, onMoveEnd, editable, showGrid = true, showRoomNames = true, preview = false, zoom = 1, zoomFocus = [0.5, 0.5], onZoomAnchorChange, onViewChange }) {
  const svg = useRef(null);
  const drag = useRef(null);
  const pan = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const viewState = { zoom, focusX: zoomFocus[0], focusY: zoomFocus[1] };
  const stop = () => {
    const active = drag.current;
    drag.current = null;
    if (active) onMoveEnd?.();
    if (active?.element.hasPointerCapture(active.pointerId)) active.element.releasePointerCapture(active.pointerId);
  };
  const clearGestures = () => {
    const element = svg.current;
    if (pan.current?.element.hasPointerCapture(pan.current.pointerId)) pan.current.element.releasePointerCapture(pan.current.pointerId);
    pan.current = null;
    if (element) {
      for (const pointerId of pointers.current.keys()) {
        if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
      }
    }
    pointers.current.clear();
    gesture.current = null;
  };
  useEffect(() => {
    const cancel = () => { stop(); clearGestures(); };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
      cancel();
    };
  }, []);
  useEffect(() => { stop(); clearGestures(); }, [planKey, plan.w, plan.d, editable]);
  useEffect(() => { if (drag.current && !items.some(item => item.id === drag.current.id)) stop(); }, [items]);
  const point = event => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null;
  };
  const anchorAt = (x, y) => {
    const matrix = svg.current?.getScreenCTM();
    const box = svg.current?.viewBox.baseVal;
    if (!matrix || !box?.width || !box.height) return null;
    const p = new DOMPoint(x, y).matrixTransform(matrix.inverse());
    return [(p.x - box.x) / box.width, (p.y - box.y) / box.height];
  };
  useEffect(() => {
    if (!onViewChange) return;
    const element = svg.current;
    const wheel = event => {
      if (event.deltaY === 0) return;
      const anchor = anchorAt(event.clientX, event.clientY);
      if (!anchor) return;
      event.preventDefault();
      onZoomAnchorChange?.(anchor);
      onViewChange(current => zoomPlanView(current,
        current.zoom * (event.deltaY < 0 ? 1.25 : 1 / 1.25), anchor));
    };
    // Reactのwheelリスナーはpassiveのため、拡大中のページスクロールはここで抑止する。
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [onViewChange, onZoomAnchorChange]);
  const handlePointerDownCapture = event => {
    const anchor = anchorAt(event.clientX, event.clientY);
    if (anchor) onZoomAnchorChange?.(anchor);
    if (event.pointerType !== 'touch' && event.button === 1 && onViewChange) {
      event.preventDefault();
      event.stopPropagation();
      const element = event.currentTarget;
      pan.current = { element, pointerId: event.pointerId, x: event.clientX, y: event.clientY, view: viewState };
      element.setPointerCapture(event.pointerId);
      element.focus();
      return;
    }
    if (event.pointerType !== 'touch' || !onViewChange || !anchor) return;

    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const element = event.currentTarget;
    if (pointers.current.size === 1) {
      if (!event.target.closest?.('.plan-furniture')) {
        gesture.current = { type: 'pan', pointerId: event.pointerId, x: event.clientX, y: event.clientY, view: viewState };
        element.setPointerCapture(event.pointerId);
      }
      return;
    }
    if (pointers.current.size !== 2) return;

    const entries = Array.from(pointers.current.entries());
    const [first, second] = entries.map(([, position]) => position);
    const distance = Math.hypot(second.x - first.x, second.y - first.y);
    const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const pinchAnchor = anchorAt(midpoint.x, midpoint.y);
    if (!distance || !pinchAnchor) return;
    gesture.current = {
      type: 'pinch',
      pointerIds: entries.map(([pointerId]) => pointerId),
      startDistance: distance,
      midpoint,
      anchor: pinchAnchor,
      view: viewState,
    };
    onZoomAnchorChange?.(pinchAnchor);
    element.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  };
  const handlePointerMove = event => {
    if (pan.current?.pointerId === event.pointerId) {
      const active = pan.current;
      const matrix = svg.current?.getScreenCTM();
      const box = svg.current?.viewBox.baseVal;
      if (matrix && box?.width && box.height) {
        const renderedWidth = Math.abs(matrix.a * box.width);
        const renderedHeight = Math.abs(matrix.d * box.height);
        onViewChange(panPlanView(active.view,
          (event.clientX - active.x) / (renderedWidth * active.view.zoom),
          (event.clientY - active.y) / (renderedHeight * active.view.zoom)));
      }
      event.preventDefault();
      return;
    }
    if (event.pointerType === 'touch' && pointers.current.has(event.pointerId)) {
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const active = gesture.current;
      const matrix = svg.current?.getScreenCTM();
      const box = svg.current?.viewBox.baseVal;
      if (active?.type === 'pan' && active.pointerId === event.pointerId && matrix && box?.width && box.height) {
        const renderedWidth = Math.abs(matrix.a * box.width);
        const renderedHeight = Math.abs(matrix.d * box.height);
        const next = panPlanView(active.view,
          (event.clientX - active.x) / (renderedWidth * active.view.zoom),
          (event.clientY - active.y) / (renderedHeight * active.view.zoom));
        onViewChange(next);
        event.preventDefault();
        return;
      }
      if (active?.type === 'pinch' && matrix && box?.width && box.height) {
        const first = pointers.current.get(active.pointerIds[0]);
        const second = pointers.current.get(active.pointerIds[1]);
        if (!first || !second) return;
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
        const zoomed = zoomPlanView(active.view, active.view.zoom * distance / active.startDistance, active.anchor);
        const renderedWidth = Math.abs(matrix.a * box.width);
        const renderedHeight = Math.abs(matrix.d * box.height);
        const next = panPlanView(zoomed,
          (midpoint.x - active.midpoint.x) / (renderedWidth * zoomed.zoom),
          (midpoint.y - active.midpoint.y) / (renderedHeight * zoomed.zoom));
        onViewChange(next);
        event.preventDefault();
        return;
      }
    }
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId || !editable) return;
    const p = point(event);
    if (p) moveItem(active.id, p.x + active.dx, p.y + active.dz);
  };
  const finishPointer = event => {
    if (pan.current?.pointerId === event.pointerId) {
      const element = pan.current.element;
      pan.current = null;
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    }
    if (event.pointerType === 'touch' && pointers.current.has(event.pointerId)) {
      pointers.current.delete(event.pointerId);
      const active = gesture.current;
      const remaining = Array.from(pointers.current.entries());
      if (active?.type === 'pinch' && remaining.length === 1) {
        const [pointerId, position] = remaining[0];
        gesture.current = { type: 'pan', pointerId, x: position.x, y: position.y, view: viewState };
      } else {
        gesture.current = null;
      }
    }
    stop();
  };
  const margin = Math.max(plan.w, plan.d) * .12;
  const viewWidth = (plan.w + margin * 2) / zoom, viewHeight = (plan.d + margin * 2) / zoom;
  const viewX = -plan.w / 2 - margin + (zoomFocus[0] - 0.5 / zoom) * (plan.w + margin * 2);
  const viewY = -plan.d / 2 - margin + (zoomFocus[1] - 0.5 / zoom) * (plan.d + margin * 2);
  const viewBox = `${viewX} ${viewY} ${viewWidth} ${viewHeight}`;
  const handleKeyDown = event => {
    if (event.target !== event.currentTarget || !onViewChange) return;
    const delta = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    onViewChange(current => panPlanView(current, delta[0] / current.zoom, delta[1] / current.zoom));
  };
  return <svg ref={svg} className="plan-view" aria-label="部屋の平面図" viewBox={viewBox} tabIndex={preview ? undefined : 0}
    onPointerDownCapture={handlePointerDownCapture}
    onPointerDown={() => !preview && setSelected(null)}
    onPointerUp={finishPointer} onPointerCancel={finishPointer} onLostPointerCapture={finishPointer}
    onPointerMove={handlePointerMove} onKeyDown={handleKeyDown}>
    {showGrid && <PlanGrid plan={plan} x={-plan.w / 2} y={-plan.d / 2} />}
    {planKey === 'custom' ? <>
      {plan.floors.map(floor => <polygon key={floor.id} points={floor.points.map(([x, z]) => `${x - plan.w / 2},${z - plan.d / 2}`).join(' ')} fill={floor.kind === 'balcony' ? '#f1efe7' : '#fff'} fillOpacity=".2" stroke="#bbc2bc" strokeWidth=".02" />)}
      {plan.walls.map(wall => {
        const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
        const handle = items.find(item => item.wallBacked === true && item.wallId === wall.id);
        return <g key={wall.id} transform={`translate(${wall.start[0] - plan.w / 2} ${wall.start[1] - plan.d / 2}) rotate(${Math.atan2(wall.end[1] - wall.start[1], wall.end[0] - wall.start[0]) * 180 / Math.PI})`}
          {...(handle && !preview ? {
            role: 'button', tabIndex: 0, 'aria-label': `${handle.name}を選択`, 'aria-pressed': selected === handle.id,
            className: 'plan-furniture', style: { cursor: 'pointer' },
            onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(handle.id); } },
            onClick: event => { event.stopPropagation(); setSelected(handle.id); },
            onPointerDown: event => {
              if (event.button !== 0) return;
              event.stopPropagation(); setSelected(handle.id);
              const p = point(event);
              if (!editable || !p) return;
              stop(); event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { id: handle.id, pointerId: event.pointerId, element: event.currentTarget, dx: handle.x - p.x, dz: handle.z - p.y };
              onMoveStart?.();
            },
          } : {})}>
          <path d={`M0 0 H${length}`} stroke={selected === handle?.id ? '#26795b' : '#46554c'} strokeWidth={plan.wallThickness * (wall.thicknessRatio ?? 1)} />
          {handle && <path d={`M0 0 H${length}`} fill="none" stroke="transparent" strokeWidth=".3" />}
          {wall.openings.map(opening => {
            const gap = `M${opening.offset} 0 h${opening.width}`;
            const gapStroke = opening.kind === 'window' ? '#83aebe' : opening.kind === 'glassdoor' ? '#8fc7d4' : '#fff';
            const gapWidth = plan.wallThickness * (wall.thicknessRatio ?? 1) + .01;
            if (opening.kind === 'window') return <path key={opening.id} d={gap} stroke={gapStroke} strokeWidth={gapWidth} />;
            if (opening.kind === 'glassdoor') return <g key={opening.id}>
              <path d={gap} stroke={gapStroke} strokeWidth={gapWidth} />
              {[1 / 3, 2 / 3].map(f => <line key={f} x1={opening.offset + opening.width * f} y1={-gapWidth / 2} x2={opening.offset + opening.width * f} y2={gapWidth / 2} stroke="#7fb8c6" strokeWidth=".02" />)}
            </g>;
            // 扉は開口の白い隙間に加えて、蝶番からの開き勝手の弧を描く。
            // 3Dと同じく左端を蝶番として開く。SVGのy軸は下向きなのでsweep-flagは1。
            const arcColor = opening.kind === 'entrance' ? '#8a4a2d' : '#8a6a4d';
            return <g key={opening.id}>
              <path d={gap} stroke={gapStroke} strokeWidth={gapWidth} />
              <path d={`M${opening.offset} 0 A${opening.width} ${opening.width} 0 0 1 ${opening.offset + opening.width} ${opening.width}`} fill="none" stroke={arcColor} strokeWidth=".04" />
              {opening.open && <line x1={opening.offset} y1="0" x2={opening.offset} y2={opening.width} stroke={arcColor} strokeWidth=".04" />}
            </g>;
          })}
        </g>;
      })}
    </> : <rect x={-plan.w / 2} y={-plan.d / 2} width={plan.w} height={plan.d} fill="#fff" fillOpacity=".2" stroke="#46554c" strokeWidth=".09" />}
    {showRoomNames && plan.annotations?.rooms?.map(room => {
      const [x, y] = roomLabelPoint(room.points);
      return <text key={room.id} className="room-name-label plan-room-name" x={x - plan.w / 2} y={y - plan.d / 2}
        textAnchor="middle" dominantBaseline="middle" fontSize=".54" pointerEvents="none">{room.name}</text>;
    })}
    {items.filter(item => item.wallBacked !== true).map(item => <g key={item.id} role={preview ? undefined : "button"} tabIndex={preview ? undefined : 0} aria-label={preview ? item.name : `${item.name}を選択`} aria-pressed={preview ? undefined : selected === item.id}
      className="plan-furniture" transform={`translate(${item.x} ${item.z})`}
      onKeyDown={event => { if (preview) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(item.id); } }}
      onPointerDown={event => {
        if (preview || event.button !== 0) return;
        event.stopPropagation(); setSelected(item.id);
        // 開口アイテムのドラッグは壁に沿った移動として図面の開口へ反映される。
        const p = point(event);
        if (!editable || !p) return;
        stop(); event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: item.id, pointerId: event.pointerId, element: event.currentTarget, dx: item.x - p.x, dz: item.z - p.y };
        onMoveStart?.();
      }}>
      <g transform={`rotate(${-item.rot * 180 / Math.PI})`}>
        {item.opening && <rect x={-item.w / 2} y={-.3} width={item.w} height=".6" fill="#000" fillOpacity="0" />}
        <rect x={-item.w / 2} y={-item.d / 2} width={item.w} height={item.d} rx=".025" fill={item.color} fillOpacity=".35" stroke={selected === item.id ? '#26795b' : '#68776d'} strokeWidth={selected === item.id ? '.055' : '.025'} />
        <path d={`M${-item.w * .3} ${-item.d * .35} H${item.w * .3}`} stroke="#68776d" strokeWidth=".025" />
      </g>
      <text textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(.14, item.w / item.name.length * 1.5)} fill="#283e32" pointerEvents="none">{item.name}</text>
    </g>)}
  </svg>;
}

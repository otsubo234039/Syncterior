import React from 'react';
import { polygonArea, wallLength } from '../utils/floor-plan';
import { roomLabelLayout } from '../utils/room-label';

export function DrawingAnnotations({ plan, visible, selected, onSelect, interactive, fontSize, layer }) {
  const annotations = plan.annotations ?? { rooms: [], dimensions: [] };
  const choose = (event, kind, id) => {
    if (!interactive) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    if (event.type === 'pointerdown' && event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); onSelect({ kind, annotationId: id });
  };
  const props = (kind, id, label) => interactive ? {
    role: 'button', tabIndex: 0, 'aria-label': label, 'aria-pressed': selected?.annotationId === id,
    onPointerDown: event => choose(event, kind, id), onKeyDown: event => choose(event, kind, id),
  } : { pointerEvents: 'none' };
  return <g className="drawing-annotations">
    {layer === 'rooms' && (visible.names || visible.areas) && annotations.rooms.map((room, i) => {
      const areaText = visible.areas ? `${polygonArea(room.points).toFixed(2)} m²` : '';
      const layout = roomLabelLayout(room.points, visible.names ? room.name : '', fontSize, areaText);
      const [x, y] = layout.point;
      return <g key={room.id} {...props('rooms', room.id, `部屋${i + 1}：${room.name}を選択`)}>
        <polygon points={room.points.map(p => p.join(',')).join(' ')} fill="#5b8f78" fillOpacity=".09"
          stroke={selected?.annotationId === room.id ? '#b85320' : '#5b8f78'} strokeWidth="1.5" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
        <text strokeWidth={layout.fontSize * .18} className="drawing-annotation-label room-name-label" x={x} y={y} fontSize={layout.fontSize} textAnchor="middle" pointerEvents="none" aria-label={`${room.name} ${areaText}`}>
          {visible.names && <tspan x={x} dy={layout.areaText ? "-.35em" : ".35em"}>{layout.name}</tspan>}
          {layout.areaText && <tspan x={x} dy={visible.names ? '1.3em' : '.35em'}>{layout.areaText}</tspan>}
        </text>
      </g>;
    })}
    {layer === 'dimensions' && visible.dimensions && annotations.dimensions.map((line, i) => <g key={line.id}
      {...props('dimensions', line.id, `寸法線${i + 1}：${wallLength(line).toFixed(2)} mを選択`)}>
      <path d={`M${line.start.join(' ')} L${line.end.join(' ')}`} fill="none" stroke="transparent" strokeWidth="18" vectorEffect="non-scaling-stroke" pointerEvents={interactive ? 'stroke' : 'none'} />
      <path d={`M${line.start.join(' ')} L${line.end.join(' ')}`} fill="none" stroke={selected?.annotationId === line.id ? '#b85320' : '#785c94'} strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
      {[line.start, line.end].map((p, index) => <circle key={index} cx={p[0]} cy={p[1]} r={fontSize * .18} fill="#785c94" pointerEvents="none" />)}
      <text strokeWidth={fontSize * .18} className="drawing-annotation-label" x={(line.start[0] + line.end[0]) / 2} y={(line.start[1] + line.end[1]) / 2}
        dy="-.5em" textAnchor="middle" fontSize={fontSize} pointerEvents="none">{wallLength(line).toFixed(2)} m</text>
    </g>)}
  </g>;
}

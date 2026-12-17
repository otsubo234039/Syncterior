import React, { useEffect, useId, useRef, useState } from 'react';
import { fullImageCrop, imageAnalysisSize, imageCropBounds, imageCropFromPoints } from '../utils/floor-plan-image-crop';

export function ImageAnalysisCrop({ image, crop, onChange, onAnalyze, onCancel, disabled }) {
  const svg = useRef(null), drag = useRef(null);
  const mask = useId();
  const [radius, setRadius] = useState(18);
  const { width, height } = image.pixels;
  const bounds = imageCropBounds(image.sourceWidth, image.sourceHeight, crop);
  const size = bounds && imageAnalysisSize(bounds);
  const analyzable = size && Math.min(size.width,size.height) >= 32;
  const corners = [[crop.x, crop.y], [crop.x + crop.width, crop.y + crop.height]];
  function release(restore = false) {
    const active = drag.current; drag.current = null;
    if (!active) return;
    if (restore) onChange(active.previous);
    if (active.node.hasPointerCapture(active.pointerId)) active.node.releasePointerCapture(active.pointerId);
  }
  useEffect(() => {
    const node = svg.current;
    const resize = () => { const scale = node.getScreenCTM()?.a; if (scale > 0) setRadius(20 / scale); };
    const observer = new ResizeObserver(resize); observer.observe(node); resize();
    return () => { observer.disconnect(); release(); };
  }, []);
  useEffect(() => {
    const cancel = () => release(true);
    const hide = () => { if (document.hidden) cancel(); };
    window.addEventListener('blur', cancel); document.addEventListener('visibilitychange', hide);
    if (disabled) cancel();
    return () => { window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', hide); };
  }, [disabled]);
  function point(event) {
    const matrix = svg.current?.getScreenCTM(); if (!matrix) return null;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [Math.max(0, Math.min(1, at.x / width)), Math.max(0, Math.min(1, at.y / height))];
  }
  return <section className="image-analysis-crop" aria-label="解析する画像の範囲">
    <p>枠の内側を解析します。取り込む部分をドラッグして囲んでください。端の点は矢印キーでも調整できます。</p>
    <svg ref={svg} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="解析範囲の選択図"
      onPointerDown={event => {
        if (disabled || event.button !== 0) return;
        const at = point(event); if (!at) return;
        event.preventDefault();
        const handle = event.target.closest('[data-crop-corner]');
        const anchor = handle ? corners[1 - Number(handle.dataset.cropCorner)] : at;
        const offset = handle ? at.map((value, axis) => value - corners[Number(handle.dataset.cropCorner)][axis]) : [0,0];
        drag.current = { node: event.currentTarget, pointerId: event.pointerId, anchor, offset, previous: crop };
        event.currentTarget.setPointerCapture(event.pointerId);
        if (!handle) onChange(imageCropFromPoints(anchor, at));
      }}
      onPointerMove={event => {
        const active = drag.current, at = point(event);
        if (active?.pointerId === event.pointerId && at) onChange(imageCropFromPoints(active.anchor, at.map((value, axis) => value - active.offset[axis])));
      }}
      onPointerUp={() => release()} onPointerCancel={() => release(true)}
      onLostPointerCapture={() => release(true)}
      onKeyDown={event => { if (event.key === 'Escape' && drag.current) { event.preventDefault(); release(true); } }}>
      <image href={image.preview} width={width} height={height} />
      <defs><mask id={mask}><rect width={width} height={height} fill="white" />
        <rect x={crop.x * width} y={crop.y * height} width={crop.width * width} height={crop.height * height} fill="black" /></mask></defs>
      <rect width={width} height={height} fill="#102b3a88" mask={`url(#${mask})`} pointerEvents="none" />
      <rect className="image-crop-selection" x={crop.x * width} y={crop.y * height} width={crop.width * width} height={crop.height * height}
        fill="none" stroke="#167861" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
      {corners.map(([x,y], index) => <g key={index} data-crop-corner={index} role="button" tabIndex={disabled ? -1 : 0}
        aria-label={`解析範囲の${index === 0 ? '左上' : '右下'}`} aria-disabled={disabled}
        transform={`translate(${x * width} ${y * height})`} className="image-crop-corner"
        onKeyDown={event => {
          const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[event.key];
          if (!delta || disabled) return;
          event.preventDefault(); event.stopPropagation();
          const next = [x,y].map((value, axis) => value + delta[axis] * (event.shiftKey ? .02 : .002));
          onChange(imageCropFromPoints(corners[1-index], next));
        }}>
        <circle r={radius} fill="transparent" />
        <circle r={radius * .35} fill="#167861" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
      </g>)}
    </svg>
    <p role="status">{bounds ? `選択範囲：${bounds.width} × ${bounds.height} px` : '元画像の32×32px以上の範囲を指定してください。'}</p>
    {bounds && !analyzable && <p role="status">範囲が細長すぎます。縮小後も短い辺が32px以上になるように調整してください。</p>}
    <p>壁や文字が途切れないよう、外周に余白を残してください。</p>
    <div className="floor-toolbar">
      <button type="button" className="sharing-button" disabled={disabled} onClick={() => { release(); onChange({ ...fullImageCrop }); }}>画像全体を選択</button>
      <button type="button" className="sharing-button primary" disabled={disabled || !analyzable} onClick={onAnalyze}>選択範囲を解析</button>
      <button type="button" className="sharing-button" disabled={disabled} onClick={onCancel}>範囲指定をキャンセル</button>
    </div>
  </section>;
}

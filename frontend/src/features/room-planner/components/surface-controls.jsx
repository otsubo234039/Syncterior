import React, { useState } from 'react';
import { roomFloorPreset, roomWallPreset, surfaceOptions, wallModes } from '../data/surfaces';
import { SurfaceImportButton } from './surface-import-button';

export function SurfaceControls({ surfaces, changeSurface, surfaceRooms = [], changeRoomSurface, textureImport, surfaceImageError, editable = true, compact = false, mobileSurfaceOrder = false }) {
  const [surfaceTarget, setSurfaceTarget] = useState('');
  const targetRoom = changeRoomSurface ? surfaceRooms.find(room => room.id === surfaceTarget) : undefined;
  const wallModeControl = <label>壁の表示<select disabled={!editable} value={surfaces?.wallMode} onChange={event => changeSurface('wallMode', event.target.value)}>{Object.entries(wallModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>;
  return surfaces ? <div className="surface-controls" role="group" aria-label="床・壁のテクスチャ">
      {!compact && <div className="section-heading"><span className="step">01</span><div><h2>床・壁のテクスチャ</h2></div></div>}
      {changeRoomSurface && surfaceRooms.length > 0 && <label className="surface-target">適用先<select disabled={!editable} value={targetRoom ? targetRoom.id : ''} onChange={event => setSurfaceTarget(event.target.value)}>
        <option value="">全体</option>{surfaceRooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>}
      {mobileSurfaceOrder && wallModeControl}
      {targetRoom ? <>
        <label>床<select disabled={!editable} value={roomFloorPreset(surfaces, targetRoom.id) ?? ''} onChange={event => changeRoomSurface(targetRoom.id, 'floor', event.target.value)}>
          <option value="">全体と同じ</option>{surfaceOptions('floor', surfaces).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        <label>壁<select disabled={!editable} value={roomWallPreset(surfaces, targetRoom.id) ?? ''} onChange={event => changeRoomSurface(targetRoom.id, 'wall', event.target.value)}>
          <option value="">全体と同じ</option>{surfaceOptions('wall', surfaces).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        <p className="surface-note">壁は、この部屋に面した側だけに適用されます。</p>
      </> : <>
        <label>床<select disabled={!editable} value={surfaces.floor} onChange={event => changeSurface('floor', event.target.value)}>{surfaceOptions('floor', surfaces).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        <label>壁<select disabled={!editable} value={surfaces.wall} onChange={event => changeSurface('wall', event.target.value)}>{surfaceOptions('wall', surfaces).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        {!mobileSurfaceOrder && wallModeControl}
      </>}
      {textureImport && <div className="surface-import-controls">
        {['floor', 'wall'].map(kind => <SurfaceImportButton key={kind + (targetRoom?.id ?? '')} kind={kind} roomId={targetRoom?.id}
          state={textureImport} disabled={!editable} />)}
        {(textureImport.error || surfaceImageError) && <p role="alert">{textureImport.error || surfaceImageError}</p>}
        {textureImport.message && <p role="status">{textureImport.message}</p>}
      </div>}
    </div> : null;
}

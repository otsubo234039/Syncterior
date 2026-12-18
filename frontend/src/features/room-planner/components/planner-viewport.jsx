import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SurfaceImageContext } from './surface-image-context';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, Environment } from '@react-three/drei';
import { initialCameraView } from '../utils/initial-camera-view';
import { roomLabelPoint } from '../utils/drawing-annotations';
import { Room } from './room';
import { FirstPersonControls } from './first-person-controls';
import { CameraPanControls } from './camera-pan-controls';
import { MOUSE, Vector3 } from 'three';
import { NorthIndicator } from './north-indicator';
import { relativeNorth } from '../utils/north-direction';
import { ViewportLoading } from './viewport-loading';

export default function PlannerViewport({ pan, planKey, plan, items, selected, setSelected, moveItem, onMoveStart, onMoveEnd, editable, walking, walkMove, world, walkStart, onExitWalking, onReadyChange, surfaces, surfaceImages, showGrid, showRoomNames, active = true }) {
  const [ready, setReady] = useState(false);
  const northArrow = useRef(null);
  useLayoutEffect(() => { onReadyChange(ready); }, [ready, onReadyChange]);
  useLayoutEffect(() => () => onReadyChange(false), [onReadyChange]);
  return <><div className="viewport-scene" aria-busy={!ready}><Canvas frameloop="demand" shadows camera={{
      position: [8, 7, 9],
      fov: 42
    }} onPointerMissed={() => { if (!walking) setSelected(null); }}>
      <Suspense fallback={null}><color attach="background" args={['#f1f0eb']} /><ambientLight intensity={1.4} /><directionalLight position={[5, 9, 4]} intensity={2.2} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} /><group><SurfaceImageContext.Provider value={surfaceImages}><Room plan={plan} planKey={planKey} items={items} selected={active && !walking ? selected : null} setSelected={active && !walking ? setSelected : ignoreSelection} moveItem={moveItem} onMoveStart={onMoveStart} onMoveEnd={onMoveEnd} editable={active && editable && !walking} surfaces={surfaces} showGrid={showGrid} /></SurfaceImageContext.Provider></group><RoomNameLabels plan={plan} visible={showRoomNames && active && !walking} /><SceneNorth north={plan.north} arrow={northArrow} /><FramePlan planKey={planKey} plan={plan} active={active && !walking} /><OrbitControls enableDamping={false} enabled={active && !walking} makeDefault target={[0, .5, 0]} minDistance={5} maxDistance={16} maxPolarAngle={Math.PI * .49} screenSpacePanning={false} mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }} /><CameraPanControls request={pan} active={active && !walking} />{walking && active && <FirstPersonControls world={world} start={walkStart} moveInput={walkMove} onExit={onExitWalking} />}<EnvironmentBoundary><Environment preset="apartment" /></EnvironmentBoundary><SceneReady onReady={setReady} /></Suspense>
    </Canvas>{active && <NorthIndicator bearing={plan.north} arrowRef={northArrow} className="north-view-indicator" />}</div>{!ready && <ViewportLoading />}</>;
}

// useFrameは描画の直前に呼ばれる。次のブラウザフレームで初回描画の完了を通知する。
function SceneReady({ onReady }) {
  const invalidate = useThree(state => state.invalidate);
  const pending = useRef(null), reported = useRef(false);
  useLayoutEffect(() => {
    reported.current = false; onReady(false); invalidate();
    return () => {
      if (pending.current !== null) cancelAnimationFrame(pending.current);
      pending.current = null; reported.current = false; onReady(false);
    };
  }, [onReady, invalidate]);
  useFrame(() => {
    if (reported.current || pending.current !== null) return;
    pending.current = requestAnimationFrame(() => {
      pending.current = null; reported.current = true; onReady(true);
    });
  });
  return null;
}

function RoomNameLabels({ plan, visible }) {
  if (!visible || !plan.annotations?.rooms) return null;
  return plan.annotations.rooms.map(room => {
    const [x,z] = roomLabelPoint(room.points);
    return <Html key={room.id} position={[x - plan.w / 2, .08, z - plan.d / 2]} center pointerEvents="none" zIndexRange={[10, 0]}>
      <span className="room-name-label room-name-3d" title={room.name}>{room.name}</span>
    </Html>;
  });
}

const ignoreSelection = () => {};

// 環境マップ(HDR)は外部CDNから取得するため、失敗時はライティング無しで3D自体は表示を続ける。
class EnvironmentBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}
function FramePlan({ planKey, plan, active }) {
  const { camera, controls, invalidate } = useThree();
  useEffect(() => {
    if (!controls || !active) return;
    // 表示開始時と一人称からの復帰時に、部屋に合わせた通常視点へ戻す。
    const view = initialCameraView(planKey, plan);
    camera.position.set(...view.position);
    controls.target.set(...view.target);
    controls.maxDistance = view.maxDistance;
    controls.maxPolarAngle = view.maxPolarAngle;
    controls.update(); invalidate();
  }, [planKey, plan.w, plan.d, plan.h, camera, controls, invalidate, active]);
  return null;
}


function SceneNorth({ north, arrow }) {
  const direction = useRef(new Vector3());
  useFrame(({ camera }) => {
    if (!arrow.current || north === undefined) return;
    camera.getWorldDirection(direction.current);
    const heading = Math.atan2(direction.current.x, -direction.current.z) * 180 / Math.PI;
    arrow.current.setAttribute('transform', `rotate(${relativeNorth(north, heading)} 50 50)`);
  });
  return null;
}

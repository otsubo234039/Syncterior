import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { createFurnitureDrag } from '../utils/furniture-drag';

export function useFurnitureDrag(enabled = true, onStart, onEnd) {
  const controls = useThree(state => state.controls);
  const canvas = useThree(state => state.gl.domElement);
  const onStartRef = useRef(onStart), onEndRef = useRef(onEnd);
  onStartRef.current = onStart;
  onEndRef.current = onEnd;
  const drag = useMemo(
    () => createFurnitureDrag(controls, canvas.ownerDocument.defaultView, {
      onStart: () => onStartRef.current?.(),
      onEnd: () => onEndRef.current?.(),
    }),
    [controls, canvas],
  );

  // Also unlock the camera when changing plans or deleting the dragged furniture.
  useEffect(() => () => drag.end(), [drag]);

  useEffect(() => {
    if (!enabled) drag.end();
  }, [drag, enabled]);

  return drag;
}

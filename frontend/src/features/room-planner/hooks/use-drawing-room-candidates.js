import { useEffect, useRef, useState } from 'react';
import { createDrawingRoomRequest } from '../utils/drawing-room-request';

export function useDrawingRoomCandidates(plan, enabled = false) {
  const [state, setState] = useState({ candidates: [], message: '', busy: false });
  const [request] = useState(() => createDrawingRoomRequest(
    () => new Worker(new URL('../utils/drawing-room-worker.js', import.meta.url), { type: 'module' }), setState));
  const source = JSON.stringify([plan.w, plan.d, plan.walls, plan.floors, plan.annotations?.rooms]);
  const latest = useRef(null); latest.current = { plan, source };
  const detect = () => request.detect(latest.current.plan, latest.current.source);
  useEffect(() => {
    if (enabled) detect(); else request.cancel();
    return request.stop;
  }, [source, enabled, request]);
  return { ...(state.source === source ? state : { candidates: [], message: '', busy: false }), detect, cancel: request.cancel };
}

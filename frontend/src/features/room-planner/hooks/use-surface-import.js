import { useEffect, useRef, useState } from 'react';
import { MAX_TEXTURES, readSurfaceTexture } from '../utils/surface-texture';
import { saveSurfaceTexture } from '../utils/surface-texture-storage';

export function useSurfaceImport({ scope, apply, textures, enabled }) {
  const [state, setState] = useState({ busy: false, error: '', message: '' });
  const request = useRef(null), mounted = useRef(true), current = useRef(null);
  current.current = { scope, apply, textures, enabled };
  const cancel = () => { request.current?.abort(); request.current = null; if (mounted.current) setState(previous => ({ ...previous, busy: false })); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancel(); }; }, []);
  useEffect(() => { cancel(); }, [scope, enabled]);
  const importTexture = async (file, kind, roomId, signal) => {
    cancel();
    if (!current.current.enabled || !['floor', 'wall'].includes(kind) || signal?.aborted) return false;
    const controller = new AbortController(), source = current.current.scope;
    const abort = () => controller.abort(); signal?.addEventListener('abort', abort, { once: true });
    request.current = controller; setState({ busy: true, error: '', message: '' });
    try {
      const { blob, name } = await readSurfaceTexture(file, { signal: controller.signal });
      const stored = await saveSurfaceTexture(blob, current.current.textures);
      if (controller.signal.aborted || !mounted.current || current.current.scope !== source || !current.current.enabled) return false;
      const id = `texture-${stored.assetId}`, library = current.current.textures ?? {};
      if (!Object.hasOwn(library, id) && Object.keys(library).length >= MAX_TEXTURES) throw new Error('取り込める素材は20件までです。');
      if (!current.current.apply({ id, entry: { name, assetId: stored.assetId }, kind, roomId })) throw new Error('この場所へ素材を適用できません。');
      setState({ busy: false, error: stored.error, message: stored.error ? '' : '素材を取り込みました。' });
      return true;
    } catch (error) {
      if (!controller.signal.aborted && mounted.current) setState({ busy: false, error: error.message || '素材を取り込めませんでした。', message: '' });
      return false;
    } finally {
      signal?.removeEventListener('abort', abort);
      if (request.current === controller) { request.current = null; if (mounted.current) setState(previous => ({ ...previous, busy: false })); }
    }
  };
  return { ...state, importTexture, cancel };
}

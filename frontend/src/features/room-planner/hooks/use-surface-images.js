import { useEffect, useRef, useState } from 'react';
import { loadSurfaceTexture } from '../utils/surface-texture-storage';

export function useSurfaceImages(textures) {
  const [state, setState] = useState({ images: {}, error: '' });
  const resources = useRef(new Map());
  const source = JSON.stringify(Object.entries(textures ?? {}).map(([id, entry]) => [id, entry.assetId]));
  useEffect(() => {
    let active = true;
    const entries = JSON.parse(source), ids = new Set(entries.map(([id]) => id));
    for (const [id, resource] of resources.current) {
      if (!ids.has(id)) { if (resource.url) URL.revokeObjectURL(resource.url); resources.current.delete(id); }
    }
    setState({ images: Object.fromEntries(entries.filter(([id]) => resources.current.get(id)?.url).map(([id]) => [id, resources.current.get(id).url])), error: '' });
    for (const [id, assetId] of entries) {
      if (!resources.current.has(id)) resources.current.set(id, { promise: loadSurfaceTexture(assetId) });
      const resource = resources.current.get(id);
      resource.promise.then(blob => {
        if (!active || resources.current.get(id) !== resource) return;
        resource.url ??= URL.createObjectURL(blob);
        setState(previous => ({ ...previous, images: { ...previous.images, [id]: resource.url } }));
      }).catch(() => {
        if (active) {
          resources.current.delete(id);
          setState(previous => ({ ...previous, error: '保存した素材を読み込めません。画像を再度取り込んでください。' }));
        }
      });
    }
    return () => { active = false; };
  }, [source, textures]);
  useEffect(() => () => { for (const resource of resources.current.values()) if (resource.url) URL.revokeObjectURL(resource.url); resources.current.clear(); }, []);
  return state;
}

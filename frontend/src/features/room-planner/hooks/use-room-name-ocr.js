import { useEffect, useRef, useState } from 'react';
import { roomOcrRegion, pointInRoom } from '../utils/room-name-candidates';

export function useRoomNameOcr(image, mode) {
  const [state, setState] = useState({ words: [], busy: false, message: '' });
  const active = useRef(null);
  const latest = useRef({ image, mode }); latest.current = { image, mode };
  const cache = useRef({ image, words: new Map() });
  const stop = () => { active.current?.abort(); active.current = null; };
  const cancel = (message = '') => { stop(); setState({ words: [], busy: false, message }); };
  useEffect(() => { cache.current = { image, words: new Map() }; cancel(); return stop; }, [image]);
  useEffect(() => {
    if (active.current) { stop(); setState({ words: [], busy: false, message: '' }); }
  }, [mode]);
  const recognize = async (points) => {
    stop();
    if (cache.current.image !== image) cache.current = { image, words: new Map() };
    const key = JSON.stringify([roomOcrRegion(points, image.pixels.width, image.pixels.height), points]);
    const messageFor = words => (points?.length >= 3 ? words.some(word => pointInRoom(word.center, points)) : words.length)
      ? '読み取った室名を確認・修正してください。' : '室名を読み取れませんでした。手入力できます。';
    const cached = cache.current.words.get(key);
    if (cached) { setState({ words: cached, busy: false, message: messageFor(cached) }); return cached; }
    const controller = new AbortController(); active.current = controller;
    setState({ words: [], busy: true, message: '画像の室名を読み取っています…' });
    try {
      const { recognizeRoomNames } = await import('../utils/room-name-ocr.js');
      if (controller.signal.aborted) return;
      const words = await recognizeRoomNames(image, controller.signal, points);
      if (active.current !== controller || controller.signal.aborted || latest.current.image !== image || latest.current.mode !== mode) return;
      active.current = null;
      if (cache.current.words.size >= 32) cache.current.words.delete(cache.current.words.keys().next().value);
      cache.current.words.set(key, words);
      setState({ words, busy: false, message: messageFor(words) });
      return words;
    } catch (error) {
      if (active.current !== controller || controller.signal.aborted || latest.current.image !== image || latest.current.mode !== mode) return;
      active.current = null;
      setState({ words: [], busy: false, message: error.message || '文字認識に失敗しました。手入力で続けられます。' });
    }
  };
  return { ...state, recognize, cancel, abort: stop };
}

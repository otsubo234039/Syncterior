import { useEffect, useRef, useState } from 'react';
import { createBrowserLayoutRepository, layoutName, validateSavedLayout } from '../utils/saved-layouts';

export function useSavedLayouts({ repository, room, surfaces, mode, status, createDocument, applyDocument, confirmLoad }) {
  const [browserRepository] = useState(() => createBrowserLayoutRepository());
  const source = repository ?? browserRepository;
  const [state, setState] = useState({ mode: null, busy: false, layouts: [], error: '', message: '' });
  const request = useRef(null);
  const generation = useRef(0);
  const cancel = () => { generation.current++; request.current?.abort(); request.current = null; };
  useEffect(() => {
    cancel();
    setState(previous => previous.busy || previous.mode
      ? { ...previous, busy: false, mode: null } : previous);
    return cancel;
  }, [source, room, surfaces, mode, status]);

  const run = async (operation, success) => {
    if (request.current || status !== 'local') return;
    const controller = new AbortController(); request.current = controller;
    setState(previous => ({ ...previous, busy: true, error: '', message: '' }));
    const timer = setTimeout(() => {
      controller.abort(); request.current = null;
      setState(previous => ({ ...previous, busy: false, error: '処理に時間がかかっています。もう一度お試しください。' }));
    }, 30_000);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    try {
      const value = await operation(controller.signal);
      if (!controller.signal.aborted) success(value);
    } catch (error) {
      if (!controller.signal.aborted) setState(previous => ({ ...previous, busy: false,
        error: ['QuotaExceededError', 'SecurityError'].includes(error.name)
          ? '保存領域を利用できません。ブラウザの設定や空き容量を確認してください。'
          : error.message || '配置を保存・読み込みできませんでした。もう一度お試しください。' }));
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  };
  const close = () => { cancel(); setState(previous => ({ ...previous, mode: null, busy: false, error: '' })); };
  const open = mode => {
    cancel();
    setState({ mode, busy: false, layouts: [], error: '', message: '' });
    if (mode === 'load') void run(async signal => {
      const layouts = await source.list({ signal });
      if (!Array.isArray(layouts) || layouts.length > 50) throw new Error('保存した配置の一覧が正しくありません。');
      const validated = layouts.map(validateSavedLayout);
      if (new Set(validated.map(layout => layout.id)).size !== validated.length) throw new Error('配置IDが重複しています。');
      return validated;
    }, layouts => setState(previous => ({ ...previous, busy: false, layouts })));
  };
  const save = name => run(async signal => {
    const result = await source.create({ name: layoutName(name), document: createDocument() }, { signal });
    return validateSavedLayout(result);
  }, result => setState(previous => ({ ...previous, busy: false, mode: null, message: `「${result.name}」を保存しました。` })));
  const load = async id => {
    const ticket = generation.current;
    if (confirmLoad && !await confirmLoad()) return;
    if (ticket !== generation.current) return;
    return run(async signal => {
      const result = validateSavedLayout(await source.get(id, { signal }));
      if (result.id !== id) throw new Error('選択した配置と取得した配置が一致しません。');
      return result;
    }, result => {
      if (!applyDocument(result.document)) throw new Error('現在のモードでは配置を読み込めません。');
      setState(previous => ({ ...previous, busy: false, mode: null, message: `「${result.name}」を読み込みました。` }));
    });
  };
  return { ...state, label: source.label ?? '保存先', open, close, save, load };
}

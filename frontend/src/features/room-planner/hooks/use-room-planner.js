import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isRoomLayout } from '../utils/room-state';
import { findFurniturePosition, furnitureRectanglesOverlap, hasFurnitureFlag, snapFurnitureToSurface, surfaceItems } from '../utils/floor-plan-furniture';
import { plans } from '../data/plans';
import { initialFurniture, uid } from '../utils/furniture';
import { createRoomSession } from '../utils/room-session';
import { createRoomHistory } from '../utils/room-history';
import { roomLink, sharedRoomId } from '../utils/room-link';
import { roomApi } from '../api/room-api';
import { useSavedLayouts } from './use-saved-layouts';
import { createLocalRoomStorage, createRoomDocument, parseRoomDocument } from '../utils/local-room-storage';
import { CUSTOM_PLAN_KEY, isFloorPlan, polygonArea } from '../utils/floor-plan';
import { createDrawingStorage, newDrawing, newDrawingId, legacyDrawingId } from '../utils/drawing-document';
import { defaultSurfaces, isSurfaceSettings, withRoomSurface } from '../data/surfaces';
import { constrainFurnitureToRoom, findFurniturePositionInRoom } from '../utils/furniture-bounds';
import { findWallItemPosition, floorPlanFromPreset, isWallBackedItem, syncWallItems } from '../utils/wall-items';
import { findWallMountPosition } from '../utils/wall-mount';
import { modelDimensionsValid } from '../utils/imported-furniture';
import { MAX_MODEL_BYTES } from '../utils/furniture-glb';
import { saveFurnitureAsset } from '../utils/furniture-asset-storage';
import { useFurnitureGeneration } from './use-furniture-generation';
import { useRoomNameIndex } from './use-room-name-index';

export function useRoomPlanner({ generateFurnitureModel = null, layoutRepository = null,
  initialWorkspaceMode = 'drawing' } = {}) {
  const [local] = useState(() => {
    const storage = createLocalRoomStorage();
    const roomId = sharedRoomId(window.location.href);
    // 共有リンクでは個人保存を読み込まず、共有先の取得を優先する。
    return { storage, roomId, restored: roomId ? { room: null, error: '' } : storage.load() };
  });
  const [localSave, setLocalSave] = useState(() => ({
    error: local.restored.error,
    message: local.restored.room ? '保存した個人配置を復元しました。' : 'このブラウザに自動保存',
  }));
  const [surfaces, setSurfaces] = useState(() => local.restored.surfaces ?? defaultSurfaces);
  const surfacesRef = useRef(surfaces);
  const sceneDrawingId = useRef(local.restored.drawingId
    ?? (local.restored.room?.customPlan ? legacyDrawingId(local.restored.room.customPlan) : undefined));
  const [session] = useState(() => createRoomSession({
    api: roomApi,
    initialRoom: { ...(local.restored.room ?? { planKey: 'studio', items: initialFurniture('studio') }),
      memo: local.restored.room?.memo ?? '' },
    roomId: local.roomId,
    onLocalChange: room => setLocalSave({ ...local.storage.save(room, sceneDrawingId.current, surfacesRef.current), message: '個人配置をこのブラウザに保存しました。' }),
    onRoomChange: id => window.history.replaceState(null, '', roomLink(window.location.href, id)),
  }));
  const collaboration = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [history] = useState(() => createRoomHistory());
  const [historyState, setHistoryState] = useState(() => history.getState());
  const historyGroup = useRef(null);
  const colorHistoryGroup = useRef(null);
  const previousCollaborationStatus = useRef(collaboration.status);
  const [placementError, setPlacementError] = useState('');
  const [workspaceMode, setWorkspaceMode] = useState(local.roomId ? 'layout' : initialWorkspaceMode);
  const [drawingStore] = useState(() => createDrawingStorage());
  const [drawingInitial] = useState(() => drawingStore.load());
  const [savedDrawing, setSavedDrawing] = useState(drawingInitial.plan);
  const [savedDrawingId, setSavedDrawingId] = useState(drawingInitial.drawingId
    ?? (drawingInitial.plan ? sceneDrawingId.current ?? legacyDrawingId(drawingInitial.plan) : undefined));
  const [drawing, setDrawing] = useState(() => ({
    plan: drawingInitial.plan ?? local.restored.room?.customPlan ?? newDrawing(),
    drawingId: savedDrawingId ?? sceneDrawingId.current ?? newDrawingId(),
    image: null, generation: 0, historyBoundary: 0, modified: false,
  }));
  const [drawingNotice, setDrawingNotice] = useState({ error: drawingInitial.error, message: drawingInitial.plan
    ? '保存した図面を開きました。' : '' });
  const roomNameIndex = useRoomNameIndex(workspaceMode === 'drawing' && collaboration.status === 'local');
  useEffect(() => {
    if (workspaceMode !== 'drawing' && !drawing.image) roomNameIndex.clear();
  }, [workspaceMode, drawing.image]);
  const drawingDirty = drawing.drawingId !== savedDrawingId || JSON.stringify(drawing.plan) !== JSON.stringify(savedDrawing);
  const [selected, setSelected] = useState(null);
  const [showSizes, setShowSizes] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [furnitureImport, setFurnitureImport] = useState({ draft: null, busy: false, error: '', message: '' });
  const modelImportController = useRef(null);
  const modelImportSaving = useRef(false);
  const { planKey, items } = collaboration.room;
  const editable = ['local', 'connected'].includes(collaboration.status) && !collaboration.changingPlan;
  const customPlan = planKey === CUSTOM_PLAN_KEY ? collaboration.room.customPlan : null;
  const preserveDrawingItems = Boolean(customPlan && sceneDrawingId.current === drawing.drawingId);
  const plan = customPlan ? { ...customPlan,
    area: customPlan.floors.filter(floor => floor.kind === 'room').reduce((area, floor) => area + polygonArea(floor.points), 0) } : plans[planKey];
  const active = items.find(item => item.id === selected);

  const captureEditorState = () => {
    const room = session.getSnapshot().room;
    return {
      room: structuredClone({ planKey: room.planKey, items: room.items,
        ...(room.planKey === CUSTOM_PLAN_KEY ? { customPlan: room.customPlan } : {}) }),
      surfaces: { ...surfacesRef.current },
      drawingId: sceneDrawingId.current,
    };
  };
  const updateHistoryState = () => setHistoryState(history.getState());
  const recordHistory = before => {
    const after = captureEditorState();
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    history.record(before);
    updateHistoryState();
  };
  const finishMoveHistory = () => {
    if (!historyGroup.current) return;
    const { before } = historyGroup.current;
    historyGroup.current = null;
    recordHistory(before);
  };
  const finishColorHistory = () => {
    if (!colorHistoryGroup.current) return;
    const { before } = colorHistoryGroup.current;
    colorHistoryGroup.current = null;
    recordHistory(before);
  };
  const beginColorChange = id => {
    if (collaboration.status !== 'local') return;
    if (colorHistoryGroup.current?.id === id) return;
    finishColorHistory();
    finishMoveHistory();
    colorHistoryGroup.current = { id, before: captureEditorState() };
  };
  const beginMoveHistory = () => {
    finishColorHistory();
    if (collaboration.status === 'local' && !historyGroup.current) historyGroup.current = { before: captureEditorState() };
  };
  const dispatchRoomOperation = (operation, historyBefore = null) => {
    const isPositionUpdate = operation.type === 'update'
      && Object.keys(operation.patch ?? {}).every(key => ['x', 'z'].includes(key));
    const isColorUpdate = operation.type === 'update'
      && Object.keys(operation.patch ?? {}).length === 1 && Object.hasOwn(operation.patch, 'color')
      && colorHistoryGroup.current?.id === operation.id;
    if (colorHistoryGroup.current && !isColorUpdate) finishColorHistory();
    if (historyGroup.current && !isPositionUpdate) finishMoveHistory();
    const before = collaboration.status === 'local' && !historyGroup.current && !colorHistoryGroup.current
      ? historyBefore ?? captureEditorState() : null;
    const accepted = session.dispatch(operation);
    if (accepted && before) recordHistory(before);
    return accepted;
  };
  const restoreEditorState = value => {
    if (collaboration.status !== 'local') return false;
    const previousSurfaces = surfacesRef.current;
    const previousDrawingId = sceneDrawingId.current;
    surfacesRef.current = { ...value.surfaces };
    sceneDrawingId.current = value.drawingId;
    if (!session.restoreLocalRoom(value.room)) {
      surfacesRef.current = previousSurfaces;
      sceneDrawingId.current = previousDrawingId;
      return false;
    }
    setSurfaces(surfacesRef.current);
    setPlacementError('');
    setSelected(null);
    return true;
  };
  const undo = () => {
    finishMoveHistory();
    finishColorHistory();
    const previous = history.undo(captureEditorState());
    if (previous && restoreEditorState(previous)) updateHistoryState();
  };
  const redo = () => {
    finishMoveHistory();
    finishColorHistory();
    const next = history.redo(captureEditorState());
    if (next && restoreEditorState(next)) updateHistoryState();
  };

  const savedLayouts = useSavedLayouts({ repository: layoutRepository, room: collaboration.room,
    surfaces, mode: workspaceMode, status: collaboration.status,
    createDocument: () => createRoomDocument(session.getSnapshot().room, sceneDrawingId.current, surfacesRef.current),
    applyDocument: document => {
      if (session.getSnapshot().status !== 'local') return false;
      const restored = parseRoomDocument(document);
      const nextSurfaces = restored.surfaces ?? defaultSurfaces;
      const nextDrawingId = restored.drawingId
        ?? (restored.room.customPlan ? legacyDrawingId(restored.room.customPlan) : undefined);
      sceneDrawingId.current = nextDrawingId;
      surfacesRef.current = nextSurfaces;
      setSurfaces(nextSurfaces);
      session.dispatch({ type: 'change-plan', ...restored.room, memo: restored.room.memo ?? '' });
      if (restored.room.customPlan) {
        roomNameIndex.clear();
        setDrawing(previous => ({ plan: restored.room.customPlan, drawingId: nextDrawingId,
          image: null, generation: previous.generation + 1, modified: true }));
      }
      setSelected(null); setPlacementError(''); setWorkspaceMode('layout');
      return true;
    },
  });

  const cancelFurnitureImport = () => {
    modelImportController.current?.abort(); modelImportSaving.current = false;
    setFurnitureImport({ draft: null, busy: false, error: '', message: '' });
  };
  useEffect(() => {
    cancelFurnitureImport();
    return () => modelImportController.current?.abort();
  }, [workspaceMode, collaboration.status, planKey, customPlan]);
  useEffect(() => {
    const draft = furnitureImport.draft;
    return () => { if (draft) draft.library.disposeFurnitureModel(draft.model.scene); };
  }, [furnitureImport.draft?.model]);

  const readFurnitureFile = async (file, metadata = {}, signal) => {
    cancelFurnitureImport();
    if (!file || signal?.aborted || collaboration.status !== 'local') return false;
    if (!/\.glb$/i.test(file.name) || file.size > MAX_MODEL_BYTES || file.size < 28) {
      setFurnitureImport({ draft: null, busy: false, error: '20MB以下のGLBファイルを選択してください。', message: '' });
      return false;
    }
    const controller = new AbortController(); modelImportController.current = controller;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    setFurnitureImport({ draft: null, busy: true, error: '', message: '' });
    try {
      const bytes = await file.arrayBuffer(); controller.signal.throwIfAborted();
      const library = await import('../utils/furniture-model'); controller.signal.throwIfAborted();
      const model = await library.loadFurnitureModel(bytes, controller.signal);
      if (controller.signal.aborted) { library.disposeFurnitureModel(model.scene); return false; }
      if (metadata.source && !modelDimensionsValid(model.size)) {
        library.disposeFurnitureModel(model.scene);
        throw new Error('生成されたモデルのサイズが配置できる範囲外です。');
      }
      const dimensions = Object.fromEntries(Object.entries(model.size).map(([key, value]) => [key, Math.max(.02, Math.min(20, value)).toFixed(3)]));
      setFurnitureImport({ draft: { bytes, library, model, name: file.name.replace(/\.glb$/i, '').slice(0,80),
        ...(metadata.source ? model.size : dimensions), ...metadata, modelUp: 'y', modelFront: 0 }, busy: false, error: '', message: '' });
      return true;
    } catch (error) {
      if (!controller.signal.aborted) setFurnitureImport({ draft: null, busy: false, error: error.message, message: '' });
      return false;
    } finally { signal?.removeEventListener('abort', abort); }
  };
  const furnitureGeneration = useFurnitureGeneration({ generate: generateFurnitureModel, readModel: readFurnitureFile,
    cancelModel: cancelFurnitureImport, workspaceMode, status: collaboration.status, planKey, customPlan });
  const updateFurnitureDraft = patch => setFurnitureImport(previous => {
    if (!previous.draft) return previous;
    const draft = { ...previous.draft, ...patch };
    if (draft.source && (Object.hasOwn(patch, 'modelUp') || Object.hasOwn(patch, 'modelFront'))) {
      Object.assign(draft, draft.library.furnitureModelSize(draft.model.scene, draft.modelUp, draft.modelFront));
    }
    return { ...previous, error: '', draft };
  });
  const importFurniture = async () => {
    const draft = furnitureImport.draft, controller = modelImportController.current;
    if (!draft || modelImportSaving.current || controller?.signal.aborted || collaboration.status !== 'local') return;
    const initial = { type: 'model', name: draft.name.trim(), w: Number(draft.w), d: Number(draft.d), h: Number(draft.h),
      modelUp: draft.modelUp, modelFront: draft.modelFront, color: '#ffffff', id: uid(), x: 0, z: 0, rot: 0 };
    const error = !initial.name || initial.name.length > 80 ? '家具の名前を1〜80文字で入力してください。'
      : !modelDimensionsValid(initial) ? '幅・奥行き・高さを0.02〜20mで入力してください。' : '';
    if (error) { setFurnitureImport(previous => ({ ...previous, error })); return; }
    const item = customPlan
      ? findFurniturePosition(initial, customPlan, items)
      : findFurniturePositionInRoom(initial, plan, items);
    if (!item || items.length >= 200) {
      setFurnitureImport(previous => ({ ...previous, error: items.length >= 200 ? '家具は200点まで配置できます。' : '家具を配置できません。家具同士や壁に重ならない位置を選んでください。' }));
      return;
    }
    modelImportSaving.current = true;
    setFurnitureImport(previous => ({ ...previous, busy: true, error: '' }));
    try {
      const stored = await saveFurnitureAsset(draft.bytes);
      const latest = session.getSnapshot();
      if (controller.signal.aborted || latest.status !== 'local') return;
      if (latest.room.planKey !== planKey || (latest.room.customPlan ?? null) !== customPlan || latest.room.items.length >= 200) {
        setFurnitureImport(previous => ({ ...previous, busy: false, error: '部屋や家具数が変わりました。現在の配置を確認して再試行してください。' }));
        return;
      }
      if (dispatchRoomOperation({ type: 'add', item: { ...item, assetId: stored.assetId } })) {
        setSelected(item.id); setPlacementError('');
        setFurnitureImport({ draft: null, busy: false, error: stored.error, message: `${item.name}を配置しました。` });
      }
    } catch {
      if (!controller.signal.aborted) setFurnitureImport(previous => ({ ...previous, busy: false, error: '家具を取り込めませんでした。再試行してください。' }));
    } finally { if (modelImportController.current === controller) modelImportSaving.current = false; }
  };

  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);
  useEffect(() => {
    if (previousCollaborationStatus.current === collaboration.status) return;
    history.clear();
    historyGroup.current = null;
    colorHistoryGroup.current = null;
    updateHistoryState();
    previousCollaborationStatus.current = collaboration.status;
  }, [collaboration.status, history]);
  useEffect(() => {
    if (!items.some(item => item.id === selected)) setSelected(null);
  }, [items, selected]);
  useEffect(() => {
    if (!drawingDirty || !drawing.modified || collaboration.status !== 'local') return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [drawingDirty, drawing.modified, collaboration.status]);

  const changePlan = key => {
    setPlacementError('');
    const historyBefore = captureEditorState();
    const previous = sceneDrawingId.current; sceneDrawingId.current = undefined;
    if (dispatchRoomOperation({ type: 'change-plan', planKey: key, items: initialFurniture(key) }, historyBefore)) setSelected(null);
    else sceneDrawingId.current = previous;
  };
  const addItem = catalogItem => {
    if (items.length >= 200) return;
    const { category, ...fields } = catalogItem;
    const initial = { ...fields, id: uid(), x: 0, z: 0, rot: 0 };
    let wallPlan = customPlan;
    if (fields.wallBacked && !customPlan) {
      // プリセット間取りは外周壁を持つ図面へ変換してから壁を追加する。共有中は変換できない。
      if (collaboration.status !== 'local' || !Object.hasOwn(plans, planKey)) {
        setPlacementError('壁の家具は図面モードの間取りでのみ配置できます。');
        return;
      }
      wallPlan = floorPlanFromPreset(plans[planKey]);
      session.dispatch({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: wallPlan, items });
      if (session.getSnapshot().room.planKey !== CUSTOM_PLAN_KEY) {
        setPlacementError('家具が壁や床に収まらないため、壁の家具を追加できません。家具を移動してから再度お試しください。');
        return;
      }
      sceneDrawingId.current = undefined;
      setSelected(null);
    }
    const pose = fields.wallBacked ? findWallItemPosition(initial, wallPlan, items) : null;
    const mountPose = fields.wallMount ? findWallMountPosition(initial, customPlan ?? plans[planKey]) : null;
    const item = fields.wallBacked
      ? (pose ? { ...initial, ...pose } : null)
      : fields.wallMount
        ? (mountPose ? { ...initial, ...mountPose } : null)
        : customPlan
          ? findFurniturePosition(initial, customPlan, items)
          : findFurniturePositionInRoom(initial, plan, items);
    setPlacementError(item ? '' : '家具を配置できません。家具同士や壁に重ならない位置を選んでください。');
    if (!item) return;
    if (dispatchRoomOperation({ type: 'add', item })) setSelected(item.id);
  };
  const dispatchPlacement = operation => {
    const room = session.getSnapshot().room;
    const before = room.items.find(item => item.id === operation.id);
    if (!before) return;
    if (isWallBackedItem(before) || before.wallMount === true) {
      session.dispatch(operation);
      setPlacementError('');
      return;
    }
    const next = operation.type === 'rotate'
      ? { ...before, rot: (before.rot + Math.PI / 2) % (Math.PI * 2) }
      : { ...before, ...operation.patch };
    const bounded = constrainFurnitureToRoom(next, room.customPlan ?? plans[room.planKey],
      operation.slideAlongWalls ? before : undefined);
    const snapped = bounded && hasFurnitureFlag(before, 'tabletop')
      ? snapFurnitureToSurface(bounded, surfaceItems(room.items)) ?? bounded : bounded;
    const context = snapped ? room.items.map(entry => entry.id === before.id ? snapped : entry) : room.items;
    const overlapping = snapped && context.some(other => furnitureRectanglesOverlap(snapped, other, context));
    const accepted = dispatchRoomOperation(operation);
    const action = operation.type === 'rotate' ? '回転' : '移動';
    setPlacementError(!accepted ? '' : overlapping
      ? `家具が重なるため${action}できません。重ならない位置へ動かしてください。`
      : !bounded ? `家具が床や壁に収まらないため${action}できません。` : '');
  };
  const update = (id, patch) => {
    if (Object.keys(patch).some(key => ['w', 'd', 'h'].includes(key))) {
      const before = session.getSnapshot().room.items.find(item => item.id === id);
      const accepted = session.dispatch({ type: 'update', id, patch });
      const after = session.getSnapshot().room.items.find(item => item.id === id);
      const rejected = accepted && before && after
        && ['w', 'd', 'h'].some(key => Object.hasOwn(patch, key) && before[key] !== patch[key])
        && ['w', 'd', 'h'].every(key => before[key] === after[key]);
      setPlacementError(rejected
        ? '家具のサイズを変更できません。0.02〜20mの範囲で、部屋と他の家具に収まる値を指定してください。' : '');
    } else if (Object.keys(patch).some(key => ['x', 'z'].includes(key))) {
      dispatchPlacement({ type: 'update', id, patch });
    } else {
      dispatchRoomOperation({ type: 'update', id, patch });
      setPlacementError('');
    }
  };
  const moveItem = (id, x, z) => dispatchPlacement({ type: 'update', id, patch: { x, z },
    ...(customPlan ? { slideAlongWalls: true } : {}) });
  const rotate = () => active && dispatchPlacement({ type: 'rotate', id: active.id });
  const removeItem = id => {
    if (id && dispatchRoomOperation({ type: 'remove', id }) && selected === id) setSelected(null);
  };
  const removeSelected = () => removeItem(selected);
  const clearLocalSave = () => setLocalSave({
    ...local.storage.clear(), message: '保存データを削除しました。画面の配置は残ります。',
  });
  const leaveRoom = () => {
    session.leave();
    setLocalSave({ error: '', message: '共同編集から退出しました。' });
  };
  const changeSurface = (kind, preset) => {
    if (collaboration.status !== 'local') return false;
    const next = { ...surfacesRef.current, [kind]: preset };
    if (!isSurfaceSettings(next) || next[kind] === surfacesRef.current[kind]) return false;
    finishColorHistory();
    const before = captureEditorState();
    surfacesRef.current = next;
    setSurfaces(next);
    setLocalSave({
      ...local.storage.save(collaboration.room, sceneDrawingId.current, next),
      message: '床・壁のテクスチャを個人配置に保存しました。',
    });
    recordHistory(before);
    return true;
  };
  // 図面モードで名前を付けた部屋ごとの床・壁テクスチャ。preset が空なら全体の設定に戻す。
  const changeRoomSurface = (roomId, kind, preset) => {
  if (collaboration.status !== 'local' || !customPlan || !['floor', 'wall'].includes(kind)) return false;
  const roomIds = (customPlan.annotations?.rooms ?? []).map(room => room.id);
  if (!roomIds.includes(roomId)) return false;
  const next = withRoomSurface(surfacesRef.current, roomId, kind, preset, roomIds);
  if (!isSurfaceSettings(next) || JSON.stringify(next) === JSON.stringify(surfacesRef.current)) return false;
  finishColorHistory();
  const before = captureEditorState();
  surfacesRef.current = next;
  setSurfaces(next);
  setLocalSave({
    ...local.storage.save(collaboration.room, sceneDrawingId.current, next),
    message: `部屋ごとの${kind === 'wall' ? '壁' : '床'}テクスチャを個人配置に保存しました。`,
  });
  recordHistory(before);
  return true;
};
  const importFloorPlan = (value, preserveItems = false, historyBefore = null) => {
    if (collaboration.status !== 'local' || !isFloorPlan(value)) return false;
    const nextItems = preserveItems && customPlan ? syncWallItems(items, value) : [];
    if (!isRoomLayout({ planKey: CUSTOM_PLAN_KEY, customPlan: value, items: nextItems })) return false;
    setSelected(null);
    setPlacementError('');
    return dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: value, items: nextItems }, historyBefore);
  };
  const replaceDrawing = (value, image = null, { newDocument = true, drawingId } = {}) => {
    if (collaboration.status !== 'local' || !isFloorPlan(value)) return false;
    if (image) roomNameIndex.start(image); else roomNameIndex.clear();
    setDrawing(previous => ({ plan: value, image, generation: previous.generation + 1, modified: true,
      drawingId: drawingId ?? (newDocument ? newDrawingId() : previous.drawingId) }));
    setDrawingNotice({ error: '', message: '図面を開きました。' });
    return true;
  };
  const startDrawingImport = () => {
    if (collaboration.status !== 'local') return false;
    roomNameIndex.clear();
    setDrawing(previous => ({ plan: null, image: null, generation: previous.generation + 1,
      drawingId: newDrawingId(), modified: true }));
    setDrawingNotice({ error: '', message: '新しい画像へ切り替えました。サイズを合わせて「図面へ変換」を押してください。' });
    return true;
  };
  const saveDrawing = value => {
    if (collaboration.status !== 'local') return false;
    const result = drawingStore.save(value, drawing.drawingId);
    setDrawingNotice({ ...result, message: result.error ? '' : '図面を保存しました。' });
    if (result.error) return false;
    setSavedDrawing(structuredClone(value));
    setSavedDrawingId(drawing.drawingId);
    setDrawing(previous => ({ ...previous, modified: false, historyBoundary: (previous.historyBoundary ?? 0) + 1 }));
    return true;
  };
  const generateFromDrawing = value => {
    const historyBefore = captureEditorState();
    const previous = sceneDrawingId.current; sceneDrawingId.current = drawing.drawingId;
    if (!importFloorPlan(value, preserveDrawingItems, historyBefore)) {
      sceneDrawingId.current = previous;
      setDrawingNotice({ error: '家具が新しい床や壁に収まりません。家具を移動・削除してから3Dへ反映してください。図面はそのまま保存できます。', message: '' });
      return false;
    }
    setWorkspaceMode('layout');
    return true;
  };
  const enterLayout = () => {
    if (savedDrawing && savedDrawingId === drawing.drawingId && !drawingDirty) {
      if (!preserveDrawingItems && items.length > 0
        && !window.confirm('保存済みの別図面を反映すると、現在の家具配置はリセットされます。続けますか？')) return false;
      return generateFromDrawing(savedDrawing);
    }
    setWorkspaceMode('layout');
    return true;
  };

  return {
    planKey, plan, items, selected, active, showSizes, showGrid, editable, surfaces, changeSurface, changeRoomSurface,
    beginColorChange, finishColorHistory,
    changePlan, addItem, update, moveItem, rotate, setSelected, removeItem, removeSelected,
    history: historyState, undo, redo, beginMoveHistory, finishMoveHistory,
    toggleSizes: () => setShowSizes(value => !value),
    toggleGrid: () => setShowGrid(value => !value),
    memo: collaboration.room.memo ?? '',
    setMemo: value => dispatchRoomOperation({ type: 'set-memo', memo: value }),
    collaboration, shareRoom: session.share, reconnect: session.reconnect, leaveRoom,
    localSave, clearLocalSave, savedLayouts,
    customPlan, importFloorPlan, placementError,
    furnitureImport, readFurnitureFile, updateFurnitureDraft, importFurniture, cancelFurnitureImport,
    furnitureGeneration,
    roomNameIndex, workspaceMode, setWorkspaceMode, drawing, drawingDirty, savedDrawing, savedDrawingId, drawingNotice, preserveDrawingItems,
    replaceDrawing, startDrawingImport, saveDrawing, generateFromDrawing, enterLayout,
    updateDrawing: (value, generation) => {
      if (collaboration.status === 'local') setDrawing(previous => previous.generation === generation
        ? { ...previous, plan: value, modified: true } : previous);
    },
    shareUrl: collaboration.roomId ? roomLink(window.location.href, collaboration.roomId) : '',
  };
}

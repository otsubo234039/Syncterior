import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { findFurniturePosition, furnitureRectanglesOverlap, hasFurnitureFlag, snapFurnitureToSurface, surfaceItems } from '../utils/floor-plan-furniture';
import { plans } from '../data/plans';
import { initialFurniture, uid } from '../utils/furniture';
import { createRoomSession } from '../utils/room-session';
import { createRoomHistory } from '../utils/room-history';
import { roomLink, sharedRoomId } from '../utils/room-link';
import { roomApi } from '../api/room-api';
import { useSavedLayouts } from './use-saved-layouts';
import { createLocalRoomStorage, createRoomDocument, parseRoomDocument } from '../utils/local-room-storage';
import { CUSTOM_PLAN_KEY, isFloorPlan, polygonArea, wallLength } from '../utils/floor-plan';
import { createDrawingStorage, newDrawingId, legacyDrawingId } from '../utils/drawing-document';
import { defaultSurfaces, isSurfaceSettings, withRoomSurface } from '../data/surfaces';
import { constrainFurnitureToRoom, findFurniturePositionInRoom } from '../utils/furniture-bounds';
import { findWallItemPosition, floorPlanFromPreset, isWallBackedItem } from '../utils/wall-items';
import { findOpeningPlacement, findWallMountPosition } from '../utils/wall-mount';
import { openingFurnitureItems, openingPatchFromItem } from '../utils/opening-items';
import { editFloorPlan } from '../utils/floor-plan-edit';
import { hasImportedFurniture, modelDimensionsValid } from '../utils/imported-furniture';
import { MAX_MODEL_BYTES } from '../utils/furniture-glb';
import { saveFurnitureAsset } from '../utils/furniture-asset-storage';
import { useFurnitureGeneration } from './use-furniture-generation';
import { useRoomNameIndex } from './use-room-name-index';
import { roomForDrawing } from '../utils/drawing-room-sync';
import { createChangeConfirmation } from '../utils/change-confirmation';
import { duplicateFurnitureOperation } from '../utils/duplicate-furniture';
import { drawingImageDocument, restoreDrawingImage } from '../utils/drawing-image';

export function useRoomPlanner({ generateFurnitureModel = null, layoutRepository = null,
  initialWorkspaceMode = 'drawing', onLeaveGuardChange = null } = {}) {
  const [confirmation] = useState(createChangeConfirmation);
  const confirmationMounted = useRef(true);
  useEffect(() => {
    confirmationMounted.current = true;
    return () => { confirmationMounted.current = false; confirmation.cancel(); };
  }, [confirmation]);
  const localLayoutChanged = useRef(false);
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
  const [drawingStore] = useState(() => createDrawingStorage());
  const [drawingInitial] = useState(() => drawingStore.load());
  const sceneDrawingId = useRef(local.restored.drawingId
    ?? (local.restored.room?.customPlan ? legacyDrawingId(local.restored.room.customPlan)
      : !local.roomId && !local.restored.room && drawingInitial.plan ? drawingInitial.drawingId ?? legacyDrawingId(drawingInitial.plan) : undefined));
  const sceneImage = useRef(local.roomId ? null : local.restored.room
    ? local.restored.image ?? null : drawingInitial.image ?? null);
  const [session] = useState(() => createRoomSession({
    api: roomApi,
    initialRoom: { ...(local.restored.room ?? (!local.roomId && drawingInitial.plan
      ? { planKey: CUSTOM_PLAN_KEY, customPlan: drawingInitial.plan, items: [] }
      : { planKey: 'studio', items: initialFurniture('studio') })),
      memo: local.restored.room?.memo ?? '' },
    roomId: local.roomId,
    onLocalChange: room => {
      localLayoutChanged.current = true;
      setLocalSave({ ...local.storage.save(room, sceneDrawingId.current, surfacesRef.current, sceneImage.current), message: '個人配置をこのブラウザに保存しました。' });
    },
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
  const [savedDrawing, setSavedDrawing] = useState(drawingInitial.plan);
  const [savedDrawingId, setSavedDrawingId] = useState(drawingInitial.drawingId
    ?? (drawingInitial.plan ? legacyDrawingId(drawingInitial.plan) : undefined));
  const [savedDrawingImage, setSavedDrawingImage] = useState(drawingInitial.image ?? null);
  const [drawing, setDrawing] = useState(() => ({
    plan: session.getSnapshot().room.customPlan ?? floorPlanFromPreset(plans[session.getSnapshot().room.planKey]),
    drawingId: sceneDrawingId.current ?? newDrawingId(),
    image: sceneImage.current, generation: 0, historyBoundary: 0, modified: false,
  }));
  const drawingRef = useRef(drawing); drawingRef.current = drawing;
  const [drawingNotice, setDrawingNotice] = useState({ error: drawingInitial.error, message: !local.restored.room && drawingInitial.plan
    ? '保存した図面を開きました。' : '' });
  const roomNameIndex = useRoomNameIndex(workspaceMode === 'drawing' && collaboration.status === 'local');
  useEffect(() => {
    if (!drawing.image && !drawing.importing) roomNameIndex.clear();
  }, [workspaceMode, drawing.image, drawing.importing]);
  useEffect(() => {
    const source = drawing.image;
    if (!source || source.pixels) return;
    const controller = new AbortController();
    restoreDrawingImage(source, { signal: controller.signal }).then(image => {
      if (controller.signal.aborted || drawingRef.current.image !== source) return;
      sceneImage.current = image;
      setDrawing(previous => previous.image === source ? { ...previous, image } : previous);
      roomNameIndex.start(image);
    }).catch(() => {
      if (!controller.signal.aborted) setDrawingNotice({ error: '保存した下絵を読み込めませんでした。図面の編集は続けられます。', message: '' });
    });
    return () => controller.abort();
  }, [drawing.image]);
  const drawingDirty = drawing.image?.preview !== savedDrawingImage?.preview || Boolean(drawing.metadataDirty) || drawing.drawingId !== savedDrawingId || JSON.stringify(drawing.plan) !== JSON.stringify(savedDrawing);
  const drawingVersion = useRef(null);
  drawingVersion.current = `${drawing.drawingId}:${drawing.generation}`;
  const drawingHasChanges = Boolean(drawing.plan && drawing.modified && drawingDirty);
  const confirmationContext = () => {
    const snapshot = session.getSnapshot();
    const { planKey, items, customPlan, memo } = snapshot.room;
    return JSON.stringify([snapshot.status, snapshot.roomId, planKey, items, customPlan, memo, drawingVersion.current]);
  };
  const askChange = (details, isCurrent = () => true) => {
    if (!confirmationMounted.current || !isCurrent()) return Promise.resolve(false);
    const context = confirmationContext();
    return confirmation.ask(details, () => context === confirmationContext() && isCurrent());
  };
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
  // 図面の開口（扉・窓）は配置データではなく図面が正本。一覧・3D・選択用に参照アイテムを導出する。
  const openingItems = customPlan ? openingFurnitureItems(customPlan) : [];
  const visibleItems = openingItems.length ? [...items, ...openingItems] : items;
  const active = visibleItems.find(item => item.id === selected);
  // 家具だけの操作では図面の履歴や下絵を捨てず、間取りの変更だけを反映する。
  const sceneSource = JSON.stringify([planKey, customPlan, sceneDrawingId.current]);
  useEffect(() => {
    const room = session.getSnapshot().room;
    const next = room.customPlan ?? floorPlanFromPreset(plans[room.planKey]);
    if (!room.customPlan) sceneImage.current = null;
    if (room.customPlan && !sceneDrawingId.current) sceneDrawingId.current = legacyDrawingId(next);
    setDrawing(previous => {
      if (JSON.stringify(previous.plan) === JSON.stringify(next)
        && (!sceneDrawingId.current || previous.drawingId === sceneDrawingId.current)
        && previous.image?.preview === sceneImage.current?.preview) return previous;
      return { plan: next, drawingId: sceneDrawingId.current ?? newDrawingId(),
        image: room.customPlan ? sceneImage.current : null,
        generation: previous.generation + 1, modified: true };
    });
  }, [sceneSource, sceneImage.current?.preview]);

  const captureEditorState = () => {
    const room = session.getSnapshot().room;
    return {
      room: structuredClone({ planKey: room.planKey, items: room.items,
        ...(room.planKey === CUSTOM_PLAN_KEY ? { customPlan: room.customPlan } : {}) }),
      surfaces: { ...surfacesRef.current },
      drawingId: sceneDrawingId.current,
      image: drawingImageDocument(sceneImage.current),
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
    const previousDrawingId = sceneDrawingId.current, previousImage = sceneImage.current;
    sceneImage.current = value.image ?? null;
    surfacesRef.current = { ...value.surfaces };
    sceneDrawingId.current = value.drawingId;
    if (!session.restoreLocalRoom(value.room)) {
      surfacesRef.current = previousSurfaces;
      sceneDrawingId.current = previousDrawingId;
      sceneImage.current = previousImage;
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
    confirmLoad: () => askChange({ title: '保存した配置を読み込みますか？',
      message: `現在の間取り・家具配置・床と壁の設定・メモを置き換えます。図面モードの内容も同じ間取りへ切り替わります。残したい内容は先に保存してください。`,
      confirmLabel: '配置を置き換えて読み込む' }),
    createDocument: () => createRoomDocument(session.getSnapshot().room, sceneDrawingId.current, surfacesRef.current, sceneImage.current),
    applyDocument: document => {
      if (session.getSnapshot().status !== 'local') return false;
      const restored = parseRoomDocument(document);
      const nextSurfaces = restored.surfaces ?? defaultSurfaces;
      const nextDrawingId = restored.drawingId
        ?? (restored.room.customPlan ? legacyDrawingId(restored.room.customPlan) : undefined);
      sceneDrawingId.current = nextDrawingId;
      sceneImage.current = restored.image ?? null;
      surfacesRef.current = nextSurfaces;
      setSurfaces(nextSurfaces);
      session.dispatch({ type: 'change-plan', ...restored.room, memo: restored.room.memo ?? '' });
      roomNameIndex.clear();
      setDrawing(previous => ({ plan: restored.room.customPlan ?? floorPlanFromPreset(plans[restored.room.planKey]),
        drawingId: nextDrawingId ?? newDrawingId(), image: sceneImage.current, generation: previous.generation + 1, modified: true }));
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
    if (selected && !visibleItems.some(item => item.id === selected)) setSelected(null);
  }, [visibleItems, selected]);
  const furnitureHasChanges = Boolean(furnitureImport.draft || furnitureImport.busy
    || furnitureGeneration.state.images.length || furnitureGeneration.state.name || furnitureGeneration.state.reading || furnitureGeneration.state.busy);
  const leaveHasChanges = drawingHasChanges || drawing.importing || drawing.selectingImage || furnitureHasChanges
    || collaboration.pending > 0 || collaboration.status === 'local' && Boolean(localSave.error && localLayoutChanged.current);
  const requestLeave = async () => !leaveHasChanges || askChange({ title: '編集中の内容を残さず移動しますか？',
    message: '未保存の図面・取り込み中の入力や、保存・送信できていない変更が失われます。保存済みの配置は残ります。',
    confirmLabel: '保存せずに移動' });
  const leaveGuard = useRef(null); leaveGuard.current = requestLeave;
  const approvedNavigation = useRef(null);
  const navigationContext = useRef(null);
  navigationContext.current = () => {
    const draft = furnitureImport.draft, generation = furnitureGeneration.state;
    return JSON.stringify([confirmationContext(), drawing.plan, drawing.metadataDraft, surfacesRef.current,
      draft && [draft.name, draft.w, draft.d, draft.h, draft.modelUp, draft.modelFront], furnitureImport.busy,
      generation.name, generation.images.map(image => image.url), generation.busy, generation.reading]);
  };
  useEffect(() => {
    onLeaveGuardChange?.({
      confirm: async () => {
        const approved = await leaveGuard.current();
        if (approved) approvedNavigation.current = navigationContext.current();
        return approved;
      },
      reset: () => { approvedNavigation.current = null; },
    });
    return () => onLeaveGuardChange?.(null);
  }, [onLeaveGuardChange]);
  useEffect(() => {
    if (!leaveHasChanges) return;
    const warn = event => {
      if (approvedNavigation.current === navigationContext.current()) { approvedNavigation.current = null; return; }
      event.preventDefault(); event.returnValue = '';
    };
    const navigate = async event => {
      const link = event.target.closest?.('a[href]');
      if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
        || link.hasAttribute('download') || link.target && link.target !== '_self') return;
      const url = new URL(link.href, window.location.href);
      if (!['http:', 'https:'].includes(url.protocol) || url.pathname === location.pathname && url.search === location.search && url.origin === location.origin) return;
      event.preventDefault();
      if (await leaveGuard.current()) {
        window.removeEventListener('beforeunload', warn);
        window.location.assign(url.href);
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', navigate);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', navigate); };
  }, [leaveHasChanges]);

  const changePlan = async key => {
    if (!editable || !Object.hasOwn(plans, key) || key === session.getSnapshot().room.planKey) return false;
    if (!await askChange({ title: '間取りを変更しますか？',
      message: `家具配置を「${plans[key].name}」の初期配置に置き換えます。現在の家具の位置・色・サイズは引き継がれません。図面モードの内容と編集履歴も切り替わります。${collaboration.status !== 'local' ? '共同編集中の部屋全体が変わり、他の参加者にも反映されます。' : ''}`,
      confirmLabel: '初期化して変更' })) return false;
    setPlacementError('');
    const historyBefore = captureEditorState();
    const previous = sceneDrawingId.current; sceneDrawingId.current = undefined;
    if (dispatchRoomOperation({ type: 'change-plan', planKey: key, items: initialFurniture(key) }, historyBefore)) {
      setSelected(null); return true;
    }
    sceneDrawingId.current = previous;
    return false;
  };
  const addItem = catalogItem => {
    if (items.length >= 200) return;
    // 棚の段数・内法はカタログ定義なので配置データには含めない。
    const { category, shelfTiers, shelfInsetX, shelfInsetZ, ...fields } = catalogItem;
    const initial = { ...fields, id: uid(), x: 0, z: 0, rot: 0 };
    // カタログの扉・ガラス引き戸は壁に付けるのではなく、図面モードと同じ壁の開口として配置する。
    const openingDoor = ['door', 'glassdoor'].includes(fields.type);
    let wallPlan = customPlan;
    if ((fields.wallBacked || openingDoor) && !customPlan) {
      // プリセット間取りは外周壁を持つ図面へ変換してから壁を追加する。共有中は変換できない。
      if (collaboration.status !== 'local' || !Object.hasOwn(plans, planKey)) {
        setPlacementError('壁の家具や扉は図面モードの間取りでのみ配置できます。');
        return;
      }
      wallPlan = floorPlanFromPreset(plans[planKey]);
      session.dispatch({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: wallPlan, items });
      if (session.getSnapshot().room.planKey !== CUSTOM_PLAN_KEY) {
        setPlacementError('家具が壁や床に収まらないため配置できません。家具を移動してから再度お試しください。');
        return;
      }
      sceneDrawingId.current = undefined;
      setSelected(null);
    }
    if (openingDoor) {
      const placement = findOpeningPlacement({ ...initial, w: fields.w }, wallPlan);
      const sourceWall = placement && wallPlan.walls.find(wall => wall.id === placement.wallId);
      const length = sourceWall && wallLength(sourceWall);
      const pointAt = distance => sourceWall.start.map((value, axis) => value + (sourceWall.end[axis] - value) * distance / length);
      const openingId = uid();
      const nextPlan = placement && sourceWall && editFloorPlan(wallPlan, { type: 'add-opening',
        wallId: placement.wallId, id: openingId, kind: fields.type,
        start: pointAt(placement.offset), end: pointAt(placement.offset + placement.width) });
      if (!nextPlan) {
        setPlacementError('扉を配置できません。壁の範囲や他の開口に収まる壁を選んでください。');
        return;
      }
      dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: nextPlan, items });
      setSelected(`opening:${openingId}`);
      setPlacementError('');
      return;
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
  const duplicateSelected = () => {
    if (!editable || !selected) return;
    const room = session.getSnapshot().room;
    if (room.items.length >= 200) {
      setPlacementError('家具は200個まで配置できます。');
      return;
    }
    const operation = duplicateFurnitureOperation(room, selected);
    if (!operation) {
      setPlacementError('家具を複製できません。同じ向きとサイズで配置できる空き場所が必要です。');
      return;
    }
    if (dispatchRoomOperation(operation)) {
      setSelected(operation.item?.id ?? operation.items.at(-1).id);
      setPlacementError('');
    }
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
    const action = operation.type === 'rotate' ? '回転' : '移動';

    // 壁外または他の家具と重なる場合は、サーバーへ送らずエラーだけ出す
    if (!snapped || overlapping) {
      setPlacementError(overlapping
        ? `家具が重なるため${action}できません。重ならない位置へ動かしてください。`
        : `家具が床や壁に収まらないため${action}できません。`);
      return;
    }

    // 移動時は、生の座標ではなく壁内にクランプ済みの座標（snapped）を送る
    const nextOperation = operation.type === 'update'
      ? { ...operation, patch: { ...operation.patch, x: snapped.x, z: snapped.z } }
      : operation;

    dispatchRoomOperation(nextOperation);
    setPlacementError('');
  };
  const update = (id, patch) => {
    // 開口アイテムのサイズ・取付高さ・開閉・色・壁に沿った移動は図面側の開口へ反映する。
    if (id.startsWith('opening:')) {
      const target = visibleItems.find(item => item.id === id);
      const keys = Object.keys(patch ?? {});
      if (!target || !customPlan || !keys.length) return;
      // 開閉だけ・色だけの変更は扉の開口へそのまま渡す。
      if (keys.length === 1 && keys[0] === 'open' && typeof patch.open === 'boolean') {
        const nextPlan = editFloorPlan(customPlan, { type: 'update-opening',
          wallId: target.wallId, openingId: target.openingId, open: patch.open });
        if (nextPlan) {
          dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: nextPlan, items });
          setPlacementError('');
        }
        return;
      }
      if (keys.length === 1 && keys[0] === 'color' && typeof patch.color === 'string') {
        const nextPlan = editFloorPlan(customPlan, { type: 'update-opening',
          wallId: target.wallId, openingId: target.openingId, color: patch.color });
        if (nextPlan) {
          dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: nextPlan, items });
          setPlacementError('');
        }
        return;
      }
      if (!keys.every(key => ['x', 'z', 'w', 'h', 'mountY'].includes(key) && Number.isFinite(patch[key]))) return;
      const next = { ...target, ...patch };
      if (['door', 'glassdoor'].includes(next.type)) next.mountY = next.h / 2;
      const openingPatch = openingPatchFromItem(next, customPlan);
      if (!openingPatch) {
        setPlacementError('開口が壁の範囲や他の開口に収まらないため変更できません。');
        return;
      }
      // 位置の変更はドラッグ位置に最も近い壁へ投影し、開口の左端（offset）へ変換する。
      // 別の壁の方が近ければ開口ごとその壁へ移す。
      if (keys.includes('x') || keys.includes('z')) {
        const placement = findOpeningPlacement(next, customPlan, target.openingId);
        if (!placement) {
          setPlacementError('開口が壁の範囲や他の開口に収まらないため移動できません。');
          return;
        }
        if (placement.wallId !== target.wallId) {
          const moved = editFloorPlan(customPlan, { type: 'move-opening', wallId: target.wallId,
            openingId: target.openingId, targetWallId: placement.wallId, offset: placement.offset });
          if (!moved) {
            setPlacementError('開口が壁の範囲や他の開口に収まらないため移動できません。');
            return;
          }
          dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: moved, items });
          setPlacementError('');
          return;
        }
        openingPatch.offset = placement.offset;
      }
      const nextPlan = editFloorPlan(customPlan, { type: 'update-opening', ...openingPatch });
      if (!nextPlan) {
        setPlacementError('開口が壁の範囲や他の開口に収まらないため変更できません。');
        return;
      }
      dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: nextPlan, items });
      setPlacementError('');
      return;
    }
    if (Object.keys(patch).some(key => ['w', 'd', 'h'].includes(key))) {
      const before = session.getSnapshot().room.items.find(item => item.id === id);
      // 扉・ガラス引き戸は床置きが前提。高さ変更時は中心高さを高さの半分へ揃え、底が床から浮かないようにする。
      const sized = before && ['door', 'glassdoor'].includes(before.type)
        && patch.mountY === undefined && Number.isFinite(patch.h)
        ? { ...patch, mountY: patch.h / 2 } : patch;
      const accepted = session.dispatch({ type: 'update', id, patch: sized });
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
  const moveItem = (id, x, z) => {
    // 開口アイテムはitems[]に無いため、壁に沿った移動は図面側の開口へ反映する。
    if (id.startsWith('opening:')) {
      update(id, { x, z });
      return;
    }
    dispatchPlacement({ type: 'update', id, patch: { x, z },
      ...(customPlan ? { slideAlongWalls: true } : {}) });
  };
  const rotate = () => active && !active.opening && dispatchPlacement({ type: 'rotate', id: active.id });
  const removeItem = id => {
    if (!id) return;
    // 開口アイテムの削除は図面側の開口を取り除く操作として扱う。
    if (id.startsWith('opening:')) {
      const target = openingItems.find(item => item.id === id);
      if (target && customPlan) {
        const nextPlan = { ...customPlan,
          walls: customPlan.walls.map(wall => wall.id === target.wallId
            ? { ...wall, openings: (wall.openings ?? []).filter(opening => opening.id !== target.openingId) }
            : wall) };
        if (dispatchRoomOperation({ type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan: nextPlan, items })
          && selected === id) setSelected(null);
      }
      return;
    }
    if (dispatchRoomOperation({ type: 'remove', id }) && selected === id) setSelected(null);
  };
  const removeSelected = () => removeItem(selected);
  const clearLocalSave = async () => {
    if (!await askChange({ title: '保存した個人配置を消去しますか？',
      message: 'このブラウザに自動保存した配置を消去します。画面の配置と名前付きの保存は残りますが、次に編集するまで自動保存は作成されません。',
      confirmLabel: '保存した個人配置を消去' })) return false;
    setLocalSave({ ...local.storage.clear(), message: '保存データを削除しました。画面の配置は残ります。' });
    return true;
  };
  const leaveRoom = async () => {
    if (session.getSnapshot().pending > 0 && !await askChange({ title: '未送信の変更を破棄して退出しますか？',
      message: 'サーバーで確定していない家具配置やメモの変更が失われます。同期を待つ場合はキャンセルしてください。',
      confirmLabel: '変更を破棄して退出' })) return false;
    session.leave();
    setLocalSave({ error: '', message: '共同編集から退出しました。' });
    return true;
  };
  const shareRoom = async () => {
    const current = session.getSnapshot();
    if (current.status === 'local' && current.configured && current.room.planKey !== CUSTOM_PLAN_KEY
      && !hasImportedFurniture(current.room) && furnitureHasChanges
      && !await askChange({ title: '取り込み中の入力を破棄して共有しますか？',
        message: '家具画像・モデルの入力と作成中の処理が失われます。配置済みの家具とメモを共同編集の部屋へ引き継ぎます。',
        confirmLabel: '入力を破棄して共有' })) return null;
    return session.share();
  };
  const changeSurface = (kind, preset) => {
    if (collaboration.status !== 'local') return false;
    const next = { ...surfacesRef.current, [kind]: preset };
    if (!isSurfaceSettings(next) || next[kind] === surfacesRef.current[kind]) return false;
    finishColorHistory();
    const before = captureEditorState();
    surfacesRef.current = next;
    localLayoutChanged.current = true;
    setSurfaces(next);
    setLocalSave({
      ...local.storage.save(collaboration.room, sceneDrawingId.current, next, sceneImage.current),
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
  localLayoutChanged.current = true;
  setSurfaces(next);
  setLocalSave({
    ...local.storage.save(collaboration.room, sceneDrawingId.current, next, sceneImage.current),
    message: `部屋ごとの${kind === 'wall' ? '壁' : '床'}テクスチャを個人配置に保存しました。`,
  });
  recordHistory(before);
  return true;
};
  const importFloorPlan = (value, preserveItems = false, historyBefore = null) => {
    if (collaboration.status !== 'local' || !isFloorPlan(value)) return false;
    const next = roomForDrawing(session.getSnapshot().room, value, preserveItems);
    if (!next) return false;
    setSelected(null);
    setPlacementError('');
    return dispatchRoomOperation({ type: 'change-plan', ...next }, historyBefore);
  };
  const replaceDrawing = async (value, image = null, { newDocument = true, drawingId, isCurrent = () => true } = {}) => {
    if (!isCurrent() || collaboration.status !== 'local' || !isFloorPlan(value)) return false;
    const nextId = drawingId ?? (newDocument ? newDrawingId() : drawing.drawingId);
    const preserve = nextId === sceneDrawingId.current;
    if ((drawingHasChanges || drawing.selectingImage || session.getSnapshot().room.items.length > 0)
      && !await askChange({ title: '編集中の図面を置き換えますか？',
        message: `図面と3Dの間取りを同時に置き換えます。未保存の図面・下絵・編集履歴が失われます。${preserve ? '同じ図面の家具配置は維持します。' : '現在の家具配置はリセットされます。'}残したい内容は先に保存してください。`,
        confirmLabel: '図面を置き換える' }, isCurrent)) return false;
    if (!isCurrent()) return false;
    const before = captureEditorState(), previousId = sceneDrawingId.current, previousImage = sceneImage.current;
    sceneDrawingId.current = nextId;
    sceneImage.current = image;
    if (!importFloorPlan(value, preserve, before)) {
      sceneDrawingId.current = previousId;
      sceneImage.current = previousImage;
      setDrawingNotice({ error: '家具が新しい床や壁に収まりません。家具を移動・削除してから変更してください。', message: '' });
      return false;
    }
    if (image) roomNameIndex.start(image); else roomNameIndex.clear();
    setDrawing(previous => ({ plan: value, image, generation: previous.generation + 1, modified: true,
      drawingId: nextId }));
    setDrawingNotice({ error: '', message: '図面を開きました。' });
    return true;
  };
  const startDrawingImport = async (isCurrent = () => true) => {
    if (!isCurrent() || collaboration.status !== 'local') return false;
    if (drawing.importing && !await askChange({ title: '別の画像を取り込みますか？',
      message: '取り込み中の画像・解析結果・サイズ補正を置き換えます。図面と家具配置の置き換えは「図面へ変換」の際に確認します。',
      confirmLabel: '画像を切り替える' }, isCurrent)) return false;
    if (!isCurrent()) return false;
    roomNameIndex.clear();
    setDrawing(previous => ({ ...previous, importing: true }));
    setDrawingNotice({ error: '', message: '新しい画像へ切り替えました。サイズを合わせて「図面へ変換」を押してください。' });
    return true;
  };
  const saveDrawing = value => {
    if (collaboration.status !== 'local') return false;
    const result = drawingStore.save(value, drawing.drawingId, drawing.image);
    setDrawingNotice({ ...result, message: result.error ? '' : '図面を保存しました。' });
    if (result.error) return false;
    setSavedDrawing(structuredClone(value));
    setSavedDrawingId(drawing.drawingId);
    setSavedDrawingImage(drawingImageDocument(drawing.image) ?? null);
    setDrawing(previous => ({ ...previous, modified: false, metadataDirty: false, metadataDraft: undefined, historyBoundary: (previous.historyBoundary ?? 0) + 1 }));
    return true;
  };
  const generateFromDrawing = async value => {
    const room = session.getSnapshot().room;
    if (JSON.stringify(room.customPlan ?? floorPlanFromPreset(plans[room.planKey])) !== JSON.stringify(value)
      && !updateDrawing(value, drawing.generation)) return false;
    return enterLayout();
  };
  const enterLayout = async () => {
    if (workspaceMode === 'layout') return true;
    if (drawing.importing || drawing.selectingImage) {
      if (!await askChange({ title: '画像の取り込みを中止しますか？',
        message: '図面へ変換する前の画像・解析結果・サイズ補正の内容が失われます。取り込みを続ける場合はキャンセルしてください。',
        confirmLabel: '取り込みを中止して移動' })) return false;
    }
    setDrawing(previous => ({ ...previous, importing: false, selectingImage: false }));
    setWorkspaceMode('layout');
    return true;
  };
  const enterDrawing = async () => {
    if (workspaceMode === 'drawing') return true;
    if (furnitureHasChanges && !await askChange({ title: '取り込み中の入力を破棄しますか？',
      message: '家具画像・モデルの入力と作成中の処理が失われます。配置済みの家具は残ります。', confirmLabel: '入力を破棄して図面へ移動' })) return false;
    roomNameIndex.start(drawing.image);
    setWorkspaceMode('drawing'); return true;
  };

  const updateDrawing = (value, generation, { transient = false } = {}) => {
    if (session.getSnapshot().status !== 'local' || generation !== drawingRef.current.generation || !isFloorPlan(value)) return false;
    if (!transient) {
      const room = session.getSnapshot().room;
      const scenePlan = room.customPlan ?? floorPlanFromPreset(plans[room.planKey]);
      if (JSON.stringify(scenePlan) !== JSON.stringify(value)) {
        const next = roomForDrawing(room, value);
        if (!next) return false;
        const before = captureEditorState(), previousId = sceneDrawingId.current;
        sceneDrawingId.current = drawingRef.current.drawingId;
        if (!dispatchRoomOperation({ type: 'change-plan', ...next }, before)) {
          sceneDrawingId.current = previousId; return false;
        }
      }
    }
    setDrawing(previous => {
      if (previous.generation !== generation) return previous;
      const committedMetadata = previous.metadataDraft && value.name === previous.metadataDraft.name.trim()
        && value.h === Number(previous.metadataDraft.h);
      return { ...previous, plan: value, modified: true,
        ...(committedMetadata ? { metadataDraft: undefined, metadataDirty: false } : {}) };
    });
    return true;
  };

  return {
    planKey, plan, items, visibleItems, selected, active, showSizes, showGrid, editable, surfaces, changeSurface, changeRoomSurface,
    beginColorChange, finishColorHistory,
    changePlan, addItem, duplicateSelected, update, moveItem, rotate, setSelected, removeItem, removeSelected,
    history: historyState, undo, redo, beginMoveHistory, finishMoveHistory,
    toggleSizes: () => setShowSizes(value => !value),
    toggleGrid: () => setShowGrid(value => !value),
    memo: collaboration.room.memo ?? '',
    setMemo: value => dispatchRoomOperation({ type: 'set-memo', memo: value }),
    collaboration, shareRoom, reconnect: session.reconnect, leaveRoom, confirmation,
    localSave, clearLocalSave, savedLayouts,
    customPlan, importFloorPlan, placementError,
    furnitureImport, readFurnitureFile, updateFurnitureDraft, importFurniture, cancelFurnitureImport,
    furnitureGeneration,
    roomNameIndex, workspaceMode, setWorkspaceMode, enterDrawing, drawing, drawingDirty, savedDrawing, savedDrawingId, savedDrawingImage, drawingNotice, preserveDrawingItems,
    replaceDrawing, startDrawingImport, saveDrawing, generateFromDrawing, enterLayout,
    setImageSelectionPending: value => {
      if (confirmationMounted.current) setDrawing(previous => Boolean(previous.selectingImage) === value
        ? previous : { ...previous, selectingImage: value });
    },
    markDrawingMetadataDirty: event => {
      const form = event.currentTarget;
      const metadataDraft = { name: form.elements.namedItem('name').value, h: form.elements.namedItem('height').value };
      setDrawing(previous => ({ ...previous, modified: true,
        metadataDirty: metadataDraft.name.trim() !== previous.plan?.name || !metadataDraft.h.trim() || Number(metadataDraft.h) !== previous.plan?.h,
        metadataDraft }));
    },
    updateDrawing,
    shareUrl: collaboration.roomId ? roomLink(window.location.href, collaboration.roomId) : '',
  };
}

function getApiBase() {
  const apiBase = import.meta.env?.VITE_TRIPO_API_URL?.trim();
  if (!apiBase) {
    throw new Error('VITE_TRIPO_API_URL が設定されていません。');
  }
  return apiBase.replace(/\/+$/, '');
}

async function readJson(response, action) {
  if (!response.ok) {
    throw new Error(`${action}に失敗しました (${response.status})`);
  }
  return response.json();
}

function waitForNextPoll(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('処理を中止しました。', 'AbortError'));
      return;
    }

    const timeoutId = setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort);
      resolve();
    }, 3000);
    function handleAbort() {
      clearTimeout(timeoutId);
      signal.removeEventListener('abort', handleAbort);
      reject(new DOMException('処理を中止しました。', 'AbortError'));
    }
    signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

export async function generateFurnitureModel(file, onProgress, { signal } = {}) {
  const apiBase = getApiBase();
  const contentType = file.type || 'image/png';

  onProgress?.('画像をアップロード中', 10);
  const uploadResponse = await fetch(`${apiBase}/furniture/upload-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, contentType }),
    signal,
  });
  const upload = await readJson(uploadResponse, '署名付きURLの取得');
  if (!upload || typeof upload !== 'object'
    || typeof upload.uploadUrl !== 'string' || typeof upload.s3Key !== 'string') {
    throw new Error('アップロード先の応答が不正です。');
  }

  const putResponse = await fetch(upload.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: file,
    signal,
  });
  if (!putResponse.ok) {
    throw new Error(`画像のアップロードに失敗しました (${putResponse.status})`);
  }

  onProgress?.('生成を開始中', 20);
  const generateResponse = await fetch(`${apiBase}/furniture/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ s3Key: upload.s3Key }),
    signal,
  });
  const generation = await readJson(generateResponse, '生成の開始');
  if (!generation || typeof generation !== 'object'
    || typeof generation.taskId !== 'string' || !generation.taskId) {
    throw new Error('生成タスクの応答が不正です。');
  }

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const statusResponse = await fetch(
      `${apiBase}/furniture/status/${encodeURIComponent(generation.taskId)}`,
      { signal },
    );
    const task = await readJson(statusResponse, '生成状態の確認');
    if (!task || typeof task !== 'object' || typeof task.status !== 'string') {
      throw new Error('生成状態の応答が不正です。');
    }
    onProgress?.(task.status, Number.isFinite(task.progress) ? task.progress : 0);

    if (task.status === 'success') {
      if (typeof task.modelUrl !== 'string' || !task.modelUrl) {
        throw new Error('生成結果の応答にモデルURLがありません。');
      }
      return { modelUrl: task.modelUrl, taskId: generation.taskId, mock: task.mock };
    }
    if (task.status === 'failed' || task.status === 'cancelled') {
      throw new Error(`3Dモデルの生成に失敗しました (${task.status})`);
    }
    if (attempt < 59) await waitForNextPoll(signal);
  }

  throw new Error('生成がタイムアウトしました。');
}

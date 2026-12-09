export class RoomApiError extends Error {
  constructor(message, status, snapshot) {
    super(message);
    this.status = status;
    this.snapshot = snapshot;
  }
}

let authTokenProvider;
export function setAuthTokenProvider(provider) {
  authTokenProvider = provider;
}

const REQUEST_TIMEOUT_MS = 10_000;
const PING_INTERVAL_MS = 5 * 60 * 1000; // 5分おきに ping（API Gateway の10分切断対策）

export function createRoomApi(baseUrl, { WebSocketClass = globalThis.WebSocket, getAuthToken } = {}) {
  const base = baseUrl?.replace(/\/$/, '');

  let ws = null;
  let connectingPromise = null;
  let pingTimer = null;
  let reqCounter = 0;

  // requestId ごとの Promise 待ち合わせマップ
  const pendingRequests = new Map();
  // 現在購読中のハンドラ（roomId -> handlers）
  let activeSub = null;

  function clearPing() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function rejectAllPending(message, status = 0) {
    for (const [id, entry] of pendingRequests.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new RoomApiError(message, status));
      pendingRequests.delete(id);
    }
  }

  async function ensureConnected() {
    if (!base) {
      throw new RoomApiError('共同編集は現在利用できません。個人での編集は引き続き利用できます。', 503);
    }
    if (ws && ws.readyState === WebSocketClass.OPEN) return ws;
    if (connectingPromise) return connectingPromise;

    connectingPromise = (async () => {
      let token;
      try {
        token = await getAuthToken?.();
      } catch {
        token = undefined;
      }

      const url = token ? `${base}?token=${encodeURIComponent(token)}` : base;

      return new Promise((resolve, reject) => {
        let socket;
        try {
          socket = new WebSocketClass(url);
        } catch {
          reject(new RoomApiError('共有サーバーに接続できません。URL設定を確認してください。', 0));
          return;
        }

        const onOpen = () => {
          ws = socket;
          clearPing();
          pingTimer = setInterval(() => {
            if (ws?.readyState === WebSocketClass.OPEN) {
              ws.send(JSON.stringify({ action: 'ping' }));
            }
          }, PING_INTERVAL_MS);
          resolve(socket);
        };

        const onError = () => {
          if (ws !== socket) {
            reject(new RoomApiError('共有サーバーに接続できません。接続を確認してください。', 0));
          }
        };

        socket.addEventListener('open', onOpen, { once: true });
        socket.addEventListener('error', onError, { once: true });

        socket.addEventListener('message', (event) => {
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch {
            activeSub?.handlers.invalid?.();
            return;
          }

          if (msg.type === 'pong') return;

          // リクエストに対するレスポンス（create / get / send）
          if (msg.requestId && pendingRequests.has(msg.requestId)) {
            const entry = pendingRequests.get(msg.requestId);
            clearTimeout(entry.timer);
            pendingRequests.delete(msg.requestId);

            if (msg.type === 'error') {
              entry.reject(new RoomApiError(msg.error || '部屋を読み込めませんでした。', msg.status ?? 500, msg.snapshot));
            } else {
              entry.resolve(msg.data);
            }
            return;
          }

          // ブロードキャスト受信（state / presence）
          if (!activeSub) return;
          if (msg.type === 'state') {
            try {
              activeSub.handlers.state(msg.data);
            } catch {
              activeSub.handlers.invalid();
            }
          } else if (msg.type === 'presence') {
            const count = msg.participants;
            if (Number.isSafeInteger(count) && count >= 1) {
              activeSub.handlers.presence(count);
            } else {
              activeSub.handlers.invalid();
            }
          }
        });

        socket.addEventListener('close', () => {
          clearPing();
          if (ws === socket) ws = null;
          rejectAllPending('共有サーバーとの接続が切れました。', 0);
          activeSub?.handlers.disconnected?.();
        });
      });
    })();

    try {
      return await connectingPromise;
    } finally {
      connectingPromise = null;
    }
  }

  async function sendRequest(action, payload = {}) {
    const socket = await ensureConnected();
    const requestId = `req-${Date.now()}-${++reqCounter}`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new RoomApiError('共有サーバーからの応答がタイムアウトしました。', 504));
      }, REQUEST_TIMEOUT_MS);

      pendingRequests.set(requestId, { resolve, reject, timer });
      socket.send(JSON.stringify({ action, requestId, ...payload }));
    });
  }

  return {
    configured: Boolean(base),
    create: (room) => sendRequest('createRoom', { room }),
    get: (id) => sendRequest('joinRoom', { roomId: id }),
    send: (id, command) => sendRequest('sendOperation', { roomId: id, command }),
    subscribe(id, handlers) {
      activeSub = { id, handlers };

      // 既に接続済みでも joinRoom を投げて最新 state と presence を確実に受け取る
      ensureConnected()
        .then((socket) => {
          if (activeSub?.id === id && socket.readyState === WebSocketClass.OPEN) {
            socket.send(JSON.stringify({ action: 'joinRoom', roomId: id }));
          }
        })
        .catch(() => {
          if (activeSub?.id === id) handlers.disconnected();
        });

      return () => {
        if (activeSub?.id === id) activeSub = null;
        clearPing();
        if (ws) {
          ws.close();
          ws = null;
        }
      };
    },
  };
}

export function resolveRoomApiUrl(runtimeConfig, buildTimeUrl) {
  return typeof runtimeConfig?.roomApiUrl === 'string' ? runtimeConfig.roomApiUrl : buildTimeUrl;
}

export const roomApi = createRoomApi(resolveRoomApiUrl(
  globalThis.SYNCTERIOR_CONFIG,
  import.meta.env?.VITE_ROOM_API_URL,
), { getAuthToken: () => authTokenProvider?.() });
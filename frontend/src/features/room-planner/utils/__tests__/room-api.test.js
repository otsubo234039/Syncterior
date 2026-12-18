import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoomApi, RoomApiError, resolveRoomApiUrl } from '../../api/room-api.js';

const roomId = 'a'.repeat(32);

function createFakeWebSocketClass({ onSend, failOnConstruct = false, failOnOpen = false } = {}) {
  const sockets = [];
  class FakeWebSocket {
    static OPEN = 1;
    static CLOSED = 3;

    constructor(url) {
      if (failOnConstruct) throw new Error('invalid url');
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.closed = false;
      this.listeners = new Map();
      sockets.push(this);

      queueMicrotask(() => {
        if (this.closed) return;
        if (failOnOpen) {
          this.emit('error', {});
          return;
        }
        this.readyState = FakeWebSocket.OPEN;
        this.emit('open', {});
      });
    }

    addEventListener(type, handler, options) {
      const list = this.listeners.get(type) ?? [];
      list.push({ handler, once: Boolean(options?.once) });
      this.listeners.set(type, list);
    }

    emit(type, event = {}) {
      const list = this.listeners.get(type) ?? [];
      this.listeners.set(type, list.filter(item => !item.once));
      for (const item of list) item.handler(event);
    }

    send(raw) {
      const payload = JSON.parse(raw);
      this.sent.push(payload);
      onSend?.(payload, this);
    }

    close() {
      if (this.closed) return;
      this.closed = true;
      this.readyState = FakeWebSocket.CLOSED;
      this.emit('close', {});
    }
  }
  return { FakeWebSocket, sockets };
}

test('API未設定時は意図しない接続先へ通信せず、利用不可を通知する', async () => {
  const { FakeWebSocket, sockets } = createFakeWebSocketClass();
  const api = createRoomApi('', { WebSocketClass: FakeWebSocket });
  assert.equal(api.configured, false);
  await assert.rejects(api.create({}), error => error instanceof RoomApiError && error.status === 503);
  assert.equal(sockets.length, 0);
});

test('設定したベースURLへ操作データをJSON形式で送信する', async () => {
  const { FakeWebSocket, sockets } = createFakeWebSocketClass({
    onSend: (msg, socket) => {
      if (msg.requestId) {
        socket.emit('message', { data: JSON.stringify({ requestId: msg.requestId, data: { id: roomId } }) });
      }
    },
  });
  const api = createRoomApi('wss://example.com/ws/', { WebSocketClass: FakeWebSocket });

  await api.create({ planKey: 'studio', items: [] });
  await api.get(roomId);
  await api.send(roomId, { id: 'operation1', planVersion: 0, operation: { type: 'remove', id: 'sofa1' } });

  const [socket] = sockets;
  assert.equal(socket.url, 'wss://example.com/ws');
  assert.equal(socket.sent[0].action, 'createRoom');
  assert.equal(socket.sent[0].room.planKey, 'studio');
  assert.equal(socket.sent[1].action, 'joinRoom');
  assert.equal(socket.sent[1].roomId, roomId);
  assert.equal(socket.sent[2].action, 'sendOperation');
  assert.equal(socket.sent[2].command.operation.type, 'remove');

  socket.close();
});

test('競合時のスナップショットを保持し、エラー・接続失敗・URL不正を区別する', async () => {
  const conflict = { planVersion: 1 };
  const conflictMock = createFakeWebSocketClass({
    onSend: (msg, socket) => {
      socket.emit('message', {
        data: JSON.stringify({
          type: 'error',
          requestId: msg.requestId,
          status: 409,
          error: '間取りを変更しました',
          snapshot: conflict,
        }),
      });
    },
  });
  const api = createRoomApi('wss://example.com/ws', { WebSocketClass: conflictMock.FakeWebSocket });
  try {
    await assert.rejects(
      api.send(roomId, {}),
      error => error.status === 409 && error.snapshot?.planVersion === conflict.planVersion,
    );
  } finally {
    conflictMock.sockets[0]?.close();
  }

  const offlineMock = createFakeWebSocketClass({ failOnOpen: true });
  const network = createRoomApi('wss://example.com/ws', { WebSocketClass: offlineMock.FakeWebSocket });
  await assert.rejects(network.get(roomId), error => error.status === 0);

  const invalidUrlMock = createFakeWebSocketClass({ failOnConstruct: true });
  const badUrl = createRoomApi('invalid-url', { WebSocketClass: invalidUrlMock.FakeWebSocket });
  await assert.rejects(badUrl.get(roomId), error => error.status === 0);
});

test('配置・参加人数・切断・不正イベントの受信と配信接続の後片付けに対応する', async () => {
  const { FakeWebSocket, sockets } = createFakeWebSocketClass();
  const received = [];
  const api = createRoomApi('wss://example.com/ws', { WebSocketClass: FakeWebSocket });

  const close = api.subscribe(roomId, {
    state: value => received.push(value),
    presence: value => received.push(value),
    disconnected: () => received.push('offline'),
    invalid: () => received.push('invalid'),
  });

  // 接続完了と初回の joinRoom 送信を待つ
  await new Promise(resolve => setTimeout(resolve, 0));

  const [socket] = sockets;
  assert.equal(socket.url, 'wss://example.com/ws');
  assert.equal(socket.sent[0].action, 'joinRoom');
  assert.equal(socket.sent[0].roomId, roomId);

  socket.emit('message', { data: JSON.stringify({ type: 'state', data: { revision: 1 } }) });
  socket.emit('message', { data: JSON.stringify({ type: 'presence', participants: 2 }) });
  socket.emit('message', { data: 'not JSON' });
  socket.emit('message', { data: JSON.stringify({ type: 'presence', participants: -1 }) });

  assert.deepEqual(received, [{ revision: 1 }, 2, 'invalid', 'invalid']);

  close();
  assert.equal(socket.closed, true);
  assert.deepEqual(received, [{ revision: 1 }, 2, 'invalid', 'invalid']);
});

test('実行時のAPI設定がビルド時の設定に優先し、空文字で共有を無効にできる', () => {
  assert.equal(resolveRoomApiUrl({ roomApiUrl: '/runtime-api' }, '/build-api'), '/runtime-api');
  assert.equal(resolveRoomApiUrl({ roomApiUrl: '' }, '/build-api'), '');
  assert.equal(createRoomApi(resolveRoomApiUrl({ roomApiUrl: '' }, '/build-api')).configured, false);
});

test('実行時のAPI設定が未指定または不正なら従来のビルド時設定を使用する', () => {
  for (const runtime of [undefined, null, {}, { roomApiUrl: 123 }, { roomApiUrl: null }]) {
    assert.equal(resolveRoomApiUrl(runtime, '/build-api'), '/build-api');
  }
  assert.equal(resolveRoomApiUrl(undefined, ''), '');
  assert.equal(resolveRoomApiUrl(undefined, undefined), undefined);
});
// In-memory API fixture for UI tests, not a production backend.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { plans } from '../../src/features/room-planner/data/plans.js';
import { isRoomMemo } from '../../src/features/room-planner/utils/room-state.js';

const rooms = new Map();
const subscribers = new Map();

// 中心間の距離と各家具の投影半径から、回転した外形の重なりを独立に検証する。
function overlaps(first, second) {
  const axes = item => [[Math.cos(item.rot), -Math.sin(item.rot)], [Math.sin(item.rot), Math.cos(item.rot)]];
  const a = axes(first), b = axes(second);
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1];
  const radius = (item, basis, axis) => Math.abs(dot(basis[0], axis)) * item.w / 2
    + Math.abs(dot(basis[1], axis)) * item.d / 2;
  const normals = [[a[0], first.d], [a[1], first.w], [b[0], second.d], [b[1], second.w]];
  return normals.every(([axis, edgeLength]) => Math.abs(dot([first.x - second.x, first.z - second.z], axis))
    < radius(first, a, axis) + radius(second, b, axis) - 1e-8 / edgeLength);
}
function acceptPlacement(candidate, previous, items) {
  return items.some(other => other.id !== candidate.id && overlaps(candidate, other)) ? previous : candidate;
}
// テストAPI側でも四隅から独立に境界を求め、確定通知で補正を取り消さない。
function constrain(item, planKey, previous) {
  if (![item.w, item.d, item.rot, item.x, item.z].every(Number.isFinite) || item.w <= 0 || item.d <= 0) return previous;
  const corners = [-1, 1].flatMap(x => [-1, 1].map(z => ({
    x: x * item.w / 2 * Math.cos(item.rot) + z * item.d / 2 * Math.sin(item.rot),
    z: -x * item.w / 2 * Math.sin(item.rot) + z * item.d / 2 * Math.cos(item.rot),
  })));
  const limitX = plans[planKey].w / 2 - Math.max(...corners.map(corner => Math.abs(corner.x)));
  const limitZ = plans[planKey].d / 2 - Math.max(...corners.map(corner => Math.abs(corner.z)));
  if (limitX < -1e-10 || limitZ < -1e-10) return previous;
  const x = Math.max(0, limitX);
  const z = Math.max(0, limitZ);
  return { ...item, x: Math.max(-x, Math.min(x, item.x)), z: Math.max(-z, Math.min(z, item.z)) };
}

function sendJson(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendError(ws, requestId, status, error, snapshot) {
  sendJson(ws, {
    type: 'error',
    ...(requestId ? { requestId } : {}),
    status,
    error,
    ...(snapshot ? { snapshot } : {}),
  });
}

function broadcastPresence(roomId) {
  const clients = subscribers.get(roomId) || new Set();
  clients.forEach(client => sendJson(client, { type: 'presence', participants: clients.size }));
}

function leaveAllRooms(ws, joinedRooms) {
  for (const roomId of joinedRooms) {
    const clients = subscribers.get(roomId);
    if (clients) {
      clients.delete(ws);
      broadcastPresence(roomId);
    }
  }
  joinedRooms.clear();
}

const server = createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: true }));
    return;
  }
  const match = /^\/api\/rooms\/([\w-]+)$/.exec(request.url);
  if (match && request.method === 'GET') {
    const room = rooms.get(match[1]);
    if (!room) {
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: '共有された部屋が見つかりません。' }));
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(room));
    return;
  }
  response.writeHead(404, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ error: '見つかりません。' }));
});

const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  const joinedRooms = new Set();

  ws.on('message', raw => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return sendError(ws, null, 400, '不正なリクエストです。');
    }

    const { action, requestId } = msg;

    if (action === 'createRoom') {
      const body = msg.room || {};
      const memo = body.memo ?? '';
      if (!isRoomMemo(memo)) {
        return sendError(ws, requestId, 400, 'メモは2000文字以内で入力してください。');
      }
      const snapshot = {
        id: randomBytes(24).toString('base64url'),
        revision: 0,
        planVersion: 0,
        appliedOperationIds: [],
        planKey: body.planKey,
        items: body.items ?? [],
        memo,
      };
      rooms.set(snapshot.id, snapshot);
      return sendJson(ws, { requestId, data: snapshot });
    }

    if (action === 'joinRoom') {
      const room = rooms.get(msg.roomId);
      if (!room) {
        return sendError(ws, requestId, 404, '共有された部屋が見つかりません。');
      }
      if (!subscribers.has(room.id)) subscribers.set(room.id, new Set());
      subscribers.get(room.id).add(ws);
      joinedRooms.add(room.id);

      if (requestId) {
        sendJson(ws, { requestId, data: room });
      }
      sendJson(ws, { type: 'state', data: room });
      broadcastPresence(room.id);
      return;
    }

    if (action === 'sendOperation') {
      const room = rooms.get(msg.roomId);
      if (!room) {
        return sendError(ws, requestId, 404, '共有された部屋が見つかりません。');
      }
      const body = msg.command || {};
      if (room.appliedOperationIds.includes(body.id)) {
        return sendJson(ws, { requestId, data: room });
      }
      if (body.planVersion !== room.planVersion) {
        return sendError(ws, requestId, 409, '間取りが変更されました。', room);
      }
      const operation = body.operation || {};
      switch (operation.type) {
        case 'add':
          if (!room.items.some(item => item.id === operation.item.id)
            && acceptPlacement(operation.item, null, room.items)) room.items.push(operation.item);
          break;
        case 'remove':
          room.items = room.items.filter(item => item.id !== operation.id);
          break;
        case 'update':
          room.items = room.items.map(item => item.id === operation.id
            ? acceptPlacement(constrain({ ...item, ...operation.patch }, room.planKey, item), item, room.items) : item);
          break;
        case 'rotate':
          room.items = room.items.map(item => item.id === operation.id
            ? acceptPlacement(constrain({ ...item, rot: (item.rot + Math.PI / 2) % (Math.PI * 2) }, room.planKey, item), item, room.items) : item);
          break;
        case 'change-plan':
          room.planKey = operation.planKey;
          room.items = operation.items;
          room.planVersion++;
          break;
        case 'set-memo':
          if (typeof operation.memo !== 'string' || operation.memo.length > 2000) {
            return sendError(ws, requestId, 400, 'メモは2000文字以内で入力してください。');
          }
          room.memo = operation.memo;
          break;
        default:
          return sendError(ws, requestId, 400, '不正な操作です。');
      }
      room.revision++;
      room.appliedOperationIds.push(body.id);
      subscribers.get(room.id)?.forEach(client => sendJson(client, { type: 'state', data: room }));
      return sendJson(ws, { requestId, data: room });
    }

    sendError(ws, requestId, 400, '不正なアクションです。');
  });

  ws.on('close', () => leaveAllRooms(ws, joinedRooms));
});

server.listen(4175, '127.0.0.1');
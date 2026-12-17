// WebSocket の Lambda(src/ws-handler.mjs)の自動テスト。
// 本物の DynamoDB と API Gateway の代わりに、メモリの中の「にせもの」を使う。
// AWS にはつながないので、何度実行してもお金もデータも動かない。
//
// 2026-12-16 に、大坪さんの版(AWS の syncterior-ws-handler)で本番に試して困った 4 つ
// (メモが消える・同時に動かすと片方が消える・重なった配置を保存する・図面の形が消える)が
// 起きないことを、ここで確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRoomService } from "../src/index.mjs";
import { makeWsHandler } from "../src/ws-handler.mjs";

// ---- にせ DynamoDB(部屋の表と接続の表) ----
const makeFakeDb = () => {
  const tables = { "syncterior-rooms": new Map(), "syncterior-connections": new Map() };
  const keyOf = (key) => key.id ?? key.connectionId;
  const conditionFailed = () => Object.assign(new Error("条件に合いません"), { name: "ConditionalCheckFailedException" });
  const tick = () => new Promise((resolve) => setImmediate(resolve)); // 本物と同じく、ほかの処理が割り込めるようにする
  const send = async (command) => {
    await tick();
    const input = structuredClone(command.input);
    const rows = tables[input.TableName];
    const kind = command.constructor.name;
    if (kind === "GetCommand") return { Item: structuredClone(rows.get(keyOf(input.Key))) };
    if (kind === "PutCommand") {
      const key = keyOf(input.Item);
      const current = rows.get(key);
      if (input.ConditionExpression === "attribute_not_exists(id)" && current) throw conditionFailed();
      if (input.ConditionExpression === "revision = :r" && current?.revision !== input.ExpressionAttributeValues[":r"]) {
        throw conditionFailed();
      }
      rows.set(key, input.Item);
      return {};
    }
    if (kind === "DeleteCommand") {
      rows.delete(keyOf(input.Key));
      return {};
    }
    if (kind === "UpdateCommand") {
      const key = keyOf(input.Key);
      rows.set(key, { ...(rows.get(key) ?? input.Key), roomId: input.ExpressionAttributeValues[":r"] });
      return {};
    }
    if (kind === "QueryCommand") {
      const roomId = input.ExpressionAttributeValues[":r"];
      return { Items: [...rows.values()].filter((row) => row.roomId === roomId).map((row) => structuredClone(row)) };
    }
    throw new Error(`にせ DB が知らない命令です: ${kind}`);
  };
  return { tables, send };
};

const setup = () => {
  const db = makeFakeDb();
  const inbox = new Map(); // 接続 ID → 届いたメッセージ
  const gone = new Set(); // もういない接続
  const post = async (_event, connectionId, payload) => {
    if (gone.has(connectionId)) return false;
    if (!inbox.has(connectionId)) inbox.set(connectionId, []);
    inbox.get(connectionId).push(structuredClone(payload));
    return true;
  };
  const handler = makeWsHandler({ rooms: makeRoomService(db.send), send: db.send, post });
  let counter = 0;
  const call = (connectionId, routeKey, body) =>
    handler({
      requestContext: { routeKey, connectionId, domainName: "example.execute-api.test", stage: "dev" },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
  const connect = (connectionId) => call(connectionId, "$connect");
  // requestId を付けて送り、その返事を返す
  const request = async (connectionId, action, payload = {}) => {
    const requestId = `req-${++counter}`;
    await call(connectionId, action, { action, requestId, ...payload });
    return (inbox.get(connectionId) ?? []).find((m) => m.requestId === requestId);
  };
  const received = (connectionId, type) => (inbox.get(connectionId) ?? []).filter((m) => m.type === type);
  return { db, inbox, gone, call, connect, request, received };
};

const sofa = { id: "sofa-1", type: "sofa", name: "ソファ", w: 1.8, d: 0.85, h: 0.8, color: "#7b8a8b", x: -1, z: -1, rot: 0 };
const table = { id: "table-1", type: "table", name: "テーブル", w: 1.0, d: 0.6, h: 0.45, color: "#a0785a", x: 1, z: 1, rot: 0 };
const command = (operation, planVersion = 0) => ({ id: `op-${Math.random().toString(36).slice(2)}`, planVersion, operation });
const drawnPlan = {
  version: 1,
  name: "テストの部屋",
  w: 6,
  d: 4,
  h: 2.4,
  wallThickness: 0.12,
  floors: [{ id: "floor-1", kind: "room", points: [[0, 0], [6, 0], [6, 4], [0, 4]] }],
  walls: [
    { id: "w1", start: [0, 0], end: [6, 0], openings: [] },
    { id: "w2", start: [6, 0], end: [6, 4], openings: [] },
    { id: "w3", start: [6, 4], end: [0, 4], openings: [] },
    { id: "w4", start: [0, 4], end: [0, 0], openings: [] },
  ],
  annotations: { rooms: [], dimensions: [] },
};

// 部屋を作って、A と B の 2 人が入った状態にする
const roomWithTwo = async (t, room = { planKey: "studio", items: [sofa, table], memo: "" }) => {
  await t.connect("A");
  await t.connect("B");
  const created = await t.request("A", "createRoom", { room });
  await t.request("A", "joinRoom", { roomId: created.data.id });
  await t.request("B", "joinRoom", { roomId: created.data.id });
  t.inbox.clear();
  return created.data.id;
};

test("createRoom: メモが保存されて返る(大坪さんの版では消えていた)", async () => {
  const t = setup();
  await t.connect("A");
  const res = await t.request("A", "createRoom", { room: { planKey: "studio", items: [], memo: "メモのテスト" } });
  assert.equal(res.type, "response");
  assert.equal(res.data.memo, "メモのテスト");
  assert.equal(t.db.tables["syncterior-rooms"].get(res.data.id).memo, "メモのテスト");
});

test("createRoom: 図面の部屋の形(customPlan)が保存されて返る(大坪さんの版では消えていた)", async () => {
  const t = setup();
  await t.connect("A");
  const res = await t.request("A", "createRoom", { room: { planKey: "custom", customPlan: drawnPlan, items: [sofa], memo: "" } });
  assert.equal(res.type, "response");
  assert.deepEqual(res.data.customPlan, drawnPlan);
});

test("createRoom: 家具が重なった部屋は作らずに 400 を返す", async () => {
  const t = setup();
  await t.connect("A");
  const res = await t.request("A", "createRoom", { room: { planKey: "studio", items: [sofa, { ...table, x: -1, z: -1 }], memo: "" } });
  assert.equal(res.type, "error");
  assert.equal(res.status, 400);
  assert.match(res.error, /家具の配置が不正です/);
  assert.equal(t.db.tables["syncterior-rooms"].size, 0);
});

test("createRoom: 知らない家具の種類は 400 を返す", async () => {
  const t = setup();
  await t.connect("A");
  const res = await t.request("A", "createRoom", { room: { planKey: "studio", items: [{ ...sofa, type: "spaceship" }], memo: "" } });
  assert.equal(res.type, "error");
  assert.equal(res.status, 400);
});

test("joinRoom: 返事・state・人数が届き、接続に roomId が付く", async () => {
  const t = setup();
  await t.connect("A");
  const created = await t.request("A", "createRoom", { room: { planKey: "studio", items: [sofa], memo: "" } });
  const res = await t.request("A", "joinRoom", { roomId: created.data.id });
  assert.equal(res.type, "response");
  assert.deepEqual(res.data, created.data);
  assert.deepEqual(t.received("A", "state").at(-1).data, created.data);
  assert.equal(t.received("A", "presence").at(-1).participants, 1);
  assert.equal(t.db.tables["syncterior-connections"].get("A").roomId, created.data.id);
});

test("joinRoom: ない部屋・形のおかしい ID は 404 を返す", async () => {
  const t = setup();
  await t.connect("A");
  for (const roomId of ["x".repeat(32), "short", undefined]) {
    const res = await t.request("A", "joinRoom", { roomId });
    assert.equal(res.type, "error");
    assert.equal(res.status, 404);
  }
});

test("sendOperation: 送った人には response、もう 1 人には state が届く", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  const res = await t.request("A", "sendOperation", { roomId, command: command({ type: "update", id: "sofa-1", patch: { x: -1.5 } }) });
  assert.equal(res.type, "response");
  assert.equal(res.data.revision, 1);
  assert.equal(res.data.items.find((i) => i.id === "sofa-1").x, -1.5);
  assert.deepEqual(t.received("B", "state").at(-1).data, res.data);
  assert.equal(t.received("A", "state").length, 0);
});

test("sendOperation: 2 人が同時に別々の家具を動かしても、両方の変更が残る(大坪さんの版では 5 回中 3 回消えた)", async () => {
  for (let round = 0; round < 5; round++) {
    const t = setup();
    const roomId = await roomWithTwo(t);
    const [a, b] = await Promise.all([
      t.request("A", "sendOperation", { roomId, command: command({ type: "update", id: "sofa-1", patch: { x: -1.5 } }) }),
      t.request("B", "sendOperation", { roomId, command: command({ type: "update", id: "table-1", patch: { x: 1.5 } }) }),
    ]);
    assert.equal(a.type, "response");
    assert.equal(b.type, "response");
    const saved = t.db.tables["syncterior-rooms"].get(roomId);
    assert.equal(saved.revision, 2);
    assert.equal(saved.items.find((i) => i.id === "sofa-1").x, -1.5);
    assert.equal(saved.items.find((i) => i.id === "table-1").x, 1.5);
  }
});

test("sendOperation: 家具を重ねる移動は、フロントと同じく何もせずに確定し、重なった部屋を保存しない", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  const res = await t.request("A", "sendOperation", { roomId, command: command({ type: "update", id: "table-1", patch: { x: -1, z: -1 } }) });
  assert.equal(res.type, "response");
  const saved = t.db.tables["syncterior-rooms"].get(roomId);
  assert.equal(saved.items.find((i) => i.id === "table-1").x, 1);
  assert.equal(saved.items.find((i) => i.id === "table-1").z, 1);
});

test("sendOperation: set-memo でメモが変わり、もう 1 人にも届く", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  const res = await t.request("A", "sendOperation", { roomId, command: command({ type: "set-memo", memo: "ソファは窓ぎわ" }) });
  assert.equal(res.data.memo, "ソファは窓ぎわ");
  assert.equal(t.received("B", "state").at(-1).data.memo, "ソファは窓ぎわ");
});

test("sendOperation: 同じ操作 ID を 2 回送っても 1 回しか適用しない", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  const once = command({ type: "rotate", id: "sofa-1" });
  await t.request("A", "sendOperation", { roomId, command: once });
  const again = await t.request("A", "sendOperation", { roomId, command: once });
  assert.equal(again.data.revision, 1);
});

test("sendOperation: 古い間取りへの操作は 409 で、今の部屋も一緒に返す", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  await t.request("A", "sendOperation", { roomId, command: command({ type: "change-plan", planKey: "family", items: [] }) });
  const res = await t.request("B", "sendOperation", { roomId, command: command({ type: "update", id: "sofa-1", patch: { x: 0 } }, 0) });
  assert.equal(res.type, "error");
  assert.equal(res.status, 409);
  assert.equal(res.snapshot.planVersion, 1);
});

test("sendOperation: 形のおかしい操作は 400 を返し、部屋は変わらない", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  const res = await t.request("A", "sendOperation", { roomId, command: command({ type: "update", id: "sofa-1", patch: { secret: 1 } }) });
  assert.equal(res.type, "error");
  assert.equal(res.status, 400);
  assert.equal(t.db.tables["syncterior-rooms"].get(roomId).revision, 0);
});

test("図面の部屋でも操作を配れて、形(customPlan)も一緒に届く", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t, { planKey: "custom", customPlan: drawnPlan, items: [sofa], memo: "" });
  const res = await t.request("A", "sendOperation", { roomId, command: command({ type: "update", id: "sofa-1", patch: { x: 1 } }) });
  assert.equal(res.type, "response");
  assert.deepEqual(t.received("B", "state").at(-1).data.customPlan, drawnPlan);
});

test("$disconnect: 接続が消え、残った人に人数が届く", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  await t.call("B", "$disconnect");
  assert.equal(t.db.tables["syncterior-connections"].has("B"), false);
  assert.equal(t.received("A", "presence").at(-1).participants, 1);
  assert.equal(t.db.tables["syncterior-rooms"].has(roomId), true);
});

test("もういない接続(410)へは送らず、接続の表から消す", async () => {
  const t = setup();
  const roomId = await roomWithTwo(t);
  t.gone.add("B");
  const res = await t.request("A", "sendOperation", { roomId, command: command({ type: "rotate", id: "sofa-1" }) });
  assert.equal(res.type, "response");
  assert.equal(t.db.tables["syncterior-connections"].has("B"), false);
});

test("ping には pong を返す", async () => {
  const t = setup();
  await t.connect("A");
  await t.call("A", "ping", { action: "ping" });
  assert.equal(t.received("A", "pong").length, 1);
});

test("JSON が壊れていたら 400 のエラーを返す", async () => {
  const t = setup();
  await t.connect("A");
  await t.call("A", "createRoom", "{壊れた");
  const error = t.received("A", "error").at(-1);
  assert.equal(error.status, 400);
});

test("AWS 用の組み立て: 送る命令(PostToConnection)の宛先と中身が正しく、410 なら false を返す", async () => {
  const { makeDefaultWsHandler } = await import("../src/ws-handler.mjs");
  const { ApiGatewayManagementApiClient } = await import("@aws-sdk/client-apigatewaymanagementapi");
  const sent = [];
  const original = ApiGatewayManagementApiClient.prototype.send;
  ApiGatewayManagementApiClient.prototype.send = async function (cmd) {
    sent.push({ endpoint: await this.config.endpoint(), input: cmd.input });
    if (cmd.input.ConnectionId === "gone") throw Object.assign(new Error("Gone"), { name: "GoneException", $metadata: { httpStatusCode: 410 } });
    return {};
  };
  try {
    const db = makeFakeDb();
    const handler = await makeDefaultWsHandler(makeRoomService(db.send), db.send);
    const event = (connectionId) => ({ requestContext: { routeKey: "ping", connectionId, domainName: "zo813pr2c7.execute-api.ap-northeast-3.amazonaws.com", stage: "dev" }, body: '{"action":"ping"}' });
    await handler(event("A"));
    assert.equal(sent[0].endpoint.hostname, "zo813pr2c7.execute-api.ap-northeast-3.amazonaws.com");
    assert.equal(sent[0].endpoint.path, "/dev");
    assert.equal(sent[0].input.ConnectionId, "A");
    assert.deepEqual(JSON.parse(Buffer.from(sent[0].input.Data).toString()), { type: "pong" });
    db.tables["syncterior-connections"].set("gone", { connectionId: "gone" });
    await handler(event("gone"));
    assert.equal(db.tables["syncterior-connections"].has("gone"), false);
  } finally {
    ApiGatewayManagementApiClient.prototype.send = original;
  }
});

test("Lambda の入口(handler): WebSocket のイベントは WebSocket の処理へ、REST のイベントは REST の処理へ振り分ける", async () => {
  const { handler } = await import("../src/index.mjs");
  const { DynamoDBDocumentClient } = await import("@aws-sdk/lib-dynamodb");
  const { ApiGatewayManagementApiClient } = await import("@aws-sdk/client-apigatewaymanagementapi");
  const db = makeFakeDb();
  const posted = [];
  const originals = [DynamoDBDocumentClient.prototype.send, ApiGatewayManagementApiClient.prototype.send];
  DynamoDBDocumentClient.prototype.send = (cmd) => db.send(cmd);
  ApiGatewayManagementApiClient.prototype.send = async (cmd) => {
    posted.push(JSON.parse(Buffer.from(cmd.input.Data).toString()));
    return {};
  };
  try {
    const ws = await handler({
      requestContext: { routeKey: "createRoom", connectionId: "A", domainName: "example.test", stage: "dev" },
      body: JSON.stringify({ action: "createRoom", requestId: "r1", room: { planKey: "studio", items: [sofa], memo: "入口のテスト" } }),
    });
    assert.equal(ws.statusCode, 200);
    assert.equal(posted[0].type, "response");
    assert.equal(posted[0].data.memo, "入口のテスト");
    const rest = await handler({ httpMethod: "GET", resource: "/rooms/{id}", pathParameters: { id: posted[0].data.id }, headers: {} });
    assert.equal(rest.statusCode, 200);
    assert.equal(JSON.parse(rest.body).memo, "入口のテスト");
  } finally {
    [DynamoDBDocumentClient.prototype.send, ApiGatewayManagementApiClient.prototype.send] = originals;
  }
});

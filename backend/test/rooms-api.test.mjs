// /rooms の Lambda(src/index.mjs)の自動テスト。
// 本物の DynamoDB の代わりに、メモリの中の小さな「にせ DynamoDB」を使う。
// AWS にはつながないので、何度実行してもお金もデータも動かない。
//
//   cd backend
//   npm install   (初回だけ)
//   npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHandler } from "../src/index.mjs";

// ---- にせ DynamoDB(GetCommand / PutCommand と条件付き書き込みだけ) ----
const makeFakeDb = () => {
  const rows = new Map();
  const conditionFailed = () => Object.assign(new Error("条件に合いません"), { name: "ConditionalCheckFailedException" });
  const send = async (command) => {
    const input = structuredClone(command.input);
    const kind = command.constructor.name;
    if (kind === "GetCommand") return { Item: structuredClone(rows.get(input.Key.id)) };
    if (kind === "PutCommand") {
      const current = rows.get(input.Item.id);
      if (input.ConditionExpression === "attribute_not_exists(id)" && current) throw conditionFailed();
      if (input.ConditionExpression === "revision = :r" && current?.revision !== input.ExpressionAttributeValues[":r"]) {
        throw conditionFailed();
      }
      rows.set(input.Item.id, input.Item);
      return {};
    }
    throw new Error(`にせ DB が知らない命令です: ${kind}`);
  };
  return { rows, send };
};

const setup = () => {
  const db = makeFakeDb();
  const handler = makeHandler(db.send);
  const call = async (httpMethod, resource, { id, body, origin = "http://localhost:5173" } = {}) => {
    const res = await handler({
      httpMethod,
      resource,
      pathParameters: id === undefined ? null : { id },
      headers: { origin },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    return { ...res, json: res.body ? JSON.parse(res.body) : undefined };
  };
  const create = (body) => call("POST", "/rooms", { body });
  const get = (id) => call("GET", "/rooms/{id}", { id });
  let n = 0;
  const op = (id, operation, { planVersion = 0, opId = `op-${++n}` } = {}) =>
    call("POST", "/rooms/{id}/operations", { id, body: { id: opId, planVersion, operation } });
  return { db, call, create, get, op };
};

// フロントのカタログ(data/catalog.js)に合わせた家具
const sofa = { id: "sofa-1", type: "sofa", name: "ソファ", w: 1.8, d: 0.85, h: 0.8, color: "#7b8a8b", x: -1, z: -1, rot: 0 };
const table = { id: "table-1", type: "table", name: "テーブル", w: 1.0, d: 0.6, h: 0.45, color: "#a0785a", x: 1, z: 1, rot: 0 };
const rug = { id: "rug-1", type: "rug", name: "ラグ", flat: true, w: 1.8, d: 1.2, h: 0.03, color: "#b7a184", x: -1, z: -1, rot: 0 };

test("部屋を作ると 201 で、32 文字の ID・revision 0・空のメモが返る", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", items: [sofa] });
  assert.equal(res.statusCode, 201);
  assert.match(res.json.id, /^[a-zA-Z0-9_-]{32}$/);
  assert.equal(res.json.revision, 0);
  assert.equal(res.json.planVersion, 0);
  assert.equal(res.json.memo, "");
  assert.deepEqual(res.json.appliedOperationIds, []);
});

test("作った部屋を取得すると同じ中身が返る", async () => {
  const { create, get } = setup();
  const created = await create({ planKey: "1ldk", items: [sofa, table], memo: "搬入経路を確認" });
  const res = await get(created.json.id);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json, created.json);
});

test("ラグ(flat)は他の家具と重ねて置けて、flat も保存される", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", items: [sofa, rug] });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json.items.find((i) => i.id === "rug-1").flat, true);
});

test("ふつうの家具どうしが重なった部屋は 400 で断る", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", items: [sofa, { ...table, x: -1, z: -1 }] });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /家具の配置が不正です/);
});

test("図面で描いた間取り(custom)なのに customPlan がないと 400", async () => {
  const { create } = setup();
  const res = await create({ planKey: "custom", items: [] });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /customPlan が必要です/);
});

test("プリセットの間取りに仕切り壁は置けない(400)", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", items: [{ ...table, id: "p-1", type: "partition" }] });
  assert.equal(res.statusCode, 400);
});

test("知らない項目が付いた家具は黙って捨てずに 400 で断る", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", items: [{ ...sofa, secret: 1 }] });
  assert.equal(res.statusCode, 400);
});

test("メモは 2000 文字まで受け付け、2001 文字は 400", async () => {
  const { create } = setup();
  assert.equal((await create({ planKey: "studio", items: [], memo: "あ".repeat(2000) })).statusCode, 201);
  const res = await create({ planKey: "studio", items: [], memo: "あ".repeat(2001) });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /2000 文字以内/);
});

test("JSON が壊れていたら 400", async () => {
  const { create } = setup();
  const res = await create("{こわれた");
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /JSON/);
});

test("家具の追加・移動・回転・削除が反映され、revision が 1 ずつ増える", async () => {
  const { create, op, get } = setup();
  const { id } = (await create({ planKey: "family", items: [sofa] })).json;
  assert.equal((await op(id, { type: "add", item: table })).statusCode, 200);
  assert.equal((await op(id, { type: "update", id: "table-1", patch: { x: 2, z: 2 } })).statusCode, 200);
  assert.equal((await op(id, { type: "rotate", id: "table-1" })).statusCode, 200);
  assert.equal((await op(id, { type: "remove", id: "sofa-1" })).statusCode, 200);
  const room = (await get(id)).json;
  assert.equal(room.revision, 4);
  assert.deepEqual(room.items.map((i) => i.id), ["table-1"]);
  assert.equal(room.items[0].x, 2);
  assert.notEqual(room.items[0].rot, 0);
});

test("サイズ変更(w / d / h)が保存される", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "family", items: [table] })).json;
  const res = await op(id, { type: "update", id: "table-1", patch: { w: 2 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json.items[0].w, 2);
});

test("set-memo でメモが変わり、取得しても残る", async () => {
  const { create, op, get } = setup();
  const { id } = (await create({ planKey: "studio", items: [] })).json;
  assert.equal((await op(id, { type: "set-memo", memo: "カーテンを測る" })).statusCode, 200);
  assert.equal((await get(id)).json.memo, "カーテンを測る");
});

test("重なる位置への移動は、フロントと同じく何もせずに確定する", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "family", items: [sofa, table] })).json;
  const res = await op(id, { type: "update", id: "table-1", patch: { x: -1, z: -1 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json.items.find((i) => i.id === "table-1").x, 1);
  assert.equal(res.json.revision, 1);
});

test("同じ操作 ID を 2 回送っても 1 回しか適用しない(再送)", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "family", items: [table] })).json;
  const first = await op(id, { type: "rotate", id: "table-1" }, { opId: "same" });
  const again = await op(id, { type: "rotate", id: "table-1" }, { opId: "same" });
  assert.equal(again.statusCode, 200);
  assert.deepEqual(again.json, first.json);
  assert.equal(again.json.revision, 1);
});

test("change-plan で間取りが変わり planVersion が上がる。古い planVersion の操作は 409", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "studio", items: [sofa] })).json;
  const changed = await op(id, { type: "change-plan", planKey: "1ldk", items: [table] });
  assert.equal(changed.statusCode, 200);
  assert.equal(changed.json.planKey, "1ldk");
  assert.equal(changed.json.planVersion, 1);
  const stale = await op(id, { type: "remove", id: "table-1" }, { planVersion: 0 });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json.snapshot.planVersion, 1);
});

test("change-plan で家具が重なる中身は 400", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "studio", items: [] })).json;
  const res = await op(id, { type: "change-plan", planKey: "1ldk", items: [sofa, { ...table, x: -1, z: -1 }] });
  assert.equal(res.statusCode, 400);
});

test("同時に書き込んで負けても、読み直して両方の変更が残る", async () => {
  const { db, create, op, get } = setup();
  const { id } = (await create({ planKey: "family", items: [sofa, table] })).json;
  // 1 回目の書き込みの直前に、別の人の変更が割り込んだことにする
  const original = db.send;
  let interrupted = false;
  const handlerWithRace = makeHandler(async (command) => {
    if (!interrupted && command.constructor.name === "PutCommand") {
      interrupted = true;
      const row = db.rows.get(id);
      db.rows.set(id, { ...row, revision: row.revision + 1, memo: "別の人のメモ", appliedOperationIds: [...row.appliedOperationIds, "other"] });
    }
    return original(command);
  });
  const res = await handlerWithRace({
    httpMethod: "POST",
    resource: "/rooms/{id}/operations",
    pathParameters: { id },
    headers: {},
    body: JSON.stringify({ id: "mine", planVersion: 0, operation: { type: "rotate", id: "table-1" } }),
  });
  assert.equal(res.statusCode, 200);
  const room = (await get(id)).json;
  assert.equal(room.memo, "別の人のメモ");
  assert.deepEqual(room.appliedOperationIds, ["other", "mine"]);
  assert.equal(room.revision, 2);
});

test("memo がない古い部屋も、空のメモとして返す", async () => {
  const { db, get } = setup();
  const id = "a".repeat(32);
  db.rows.set(id, { id, revision: 3, planVersion: 0, planKey: "studio", items: [], appliedOperationIds: [] });
  const res = await get(id);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json.memo, "");
});

test("ない部屋・形のおかしい ID は 404", async () => {
  const { get } = setup();
  assert.equal((await get("b".repeat(32))).statusCode, 404);
  assert.equal((await get("short")).statusCode, 404);
});

test("CORS: 許可した画面には自分のオリジンを返し、OPTIONS は 204", async () => {
  const { call } = setup();
  const local = await call("OPTIONS", "/rooms", { origin: "http://localhost:5173" });
  assert.equal(local.statusCode, 204);
  assert.equal(local.headers["Access-Control-Allow-Origin"], "http://localhost:5173");
  const other = await call("OPTIONS", "/rooms", { origin: "https://evil.example" });
  assert.equal(other.headers["Access-Control-Allow-Origin"], "https://syncterior.vercel.app");
});

test("知らないパスは 404", async () => {
  const { call } = setup();
  assert.equal((await call("DELETE", "/rooms/{id}", { id: "c".repeat(32) })).statusCode, 404);
});

// ---- 2026-12-10: 卓上家具(#155・#156)----
const lowTable = { id: "table-2", type: "table", name: "ローテーブル", surface: true, w: 1, d: 0.55, h: 0.38, color: "#b88b62", x: 0, z: 0, rot: 0 };
const tableLamp = { id: "lamp-1", type: "tablelamp", name: "卓上ランプ", tabletop: true, w: 0.18, d: 0.18, h: 0.42, color: "#d9b380", x: 0.2, z: 0, rot: 0 };
const monitor = { id: "monitor-1", type: "monitor", name: "モニター", tabletop: true, w: 0.55, d: 0.2, h: 0.45, color: "#2c2f33", x: 2, z: 2, rot: 0 };

test("新しい家具の種類(モニターなど)と surface / tabletop を受け付けて保存する", async () => {
  const { create } = setup();
  const res = await create({ planKey: "family", items: [lowTable, monitor] });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json.items.find((i) => i.id === "table-2").surface, true);
  assert.equal(res.json.items.find((i) => i.id === "monitor-1").tabletop, true);
});

test("卓上ランプはテーブルの天板の上に置ける(重なっても断らない)", async () => {
  const { create } = setup();
  const res = await create({ planKey: "family", items: [lowTable, tableLamp] });
  assert.equal(res.statusCode, 201);
});

test("卓上ランプをテーブルの上へ動かすと天板の上に乗る", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "family", items: [lowTable, { ...tableLamp, x: 2, z: 2 }] })).json;
  const res = await op(id, { type: "update", id: "lamp-1", patch: { x: 0.3, z: 0.1 } });
  assert.equal(res.statusCode, 200);
  const lamp = res.json.items.find((i) => i.id === "lamp-1");
  assert.equal(lamp.x, 0.3);
  assert.equal(lamp.z, 0.1);
});

test("卓上家具でないもの(ソファ)はテーブルと重ねて置けない", async () => {
  const { create } = setup();
  const res = await create({ planKey: "family", items: [lowTable, { ...sofa, x: 0, z: 0 }] });
  assert.equal(res.statusCode, 400);
});

// ---- 2026-12-16: 図面で描いた間取り(custom)の共有(BE-11 のサーバー側)----
// 6m × 4m の長方形の部屋。座標は図面の左上が (0, 0)、家具の x / z は部屋の中心が原点。
const drawnPlan = {
  version: 1,
  name: "テストの部屋",
  w: 6,
  d: 4,
  h: 2.4,
  wallThickness: 0.12,
  floors: [{ id: "floor-1", kind: "room", points: [[0, 0], [6, 0], [6, 4], [0, 4]] }],
  walls: [
    { id: "wall-n", start: [0, 0], end: [6, 0], openings: [] },
    { id: "wall-e", start: [6, 0], end: [6, 4], openings: [{ id: "win-1", kind: "window", offset: 1, width: 1.2, bottom: 0.9, height: 1.1 }] },
    { id: "wall-s", start: [6, 4], end: [0, 4], openings: [{ id: "door-1", kind: "door", offset: 0.5, width: 0.8, bottom: 0, height: 2 }] },
    { id: "wall-w", start: [0, 4], end: [0, 0], openings: [] },
  ],
  annotations: { rooms: [{ id: "room-1", name: "LDK", points: [[0, 0], [6, 0], [6, 4], [0, 4]] }], dimensions: [] },
};
const partition = { id: "part-1", type: "partition", name: "仕切り壁", wallBacked: true, w: 2.4, d: 0.12, h: 2.4, color: "#ece5d8", x: 1.5, z: 0, rot: Math.PI / 2 };

test("図面の間取りで部屋を作ると 201 で、customPlan も保存されて取得で返る", async () => {
  const { create, get } = setup();
  const created = await create({ planKey: "custom", customPlan: drawnPlan, items: [sofa], memo: "図面から" });
  assert.equal(created.statusCode, 201);
  assert.deepEqual(created.json.customPlan, drawnPlan);
  const res = await get(created.json.id);
  assert.deepEqual(res.json, created.json);
});

test("プリセットの間取りのスナップショットには customPlan が付かない", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", items: [sofa] });
  assert.equal(res.statusCode, 201);
  assert.equal("customPlan" in res.json, false);
});

test("プリセットの間取りに customPlan を付けると 400", async () => {
  const { create } = setup();
  const res = await create({ planKey: "studio", customPlan: drawnPlan, items: [] });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /customPlan は送れません/);
});

test("形がおかしい図面(壁が図面の外に出ている)は 400", async () => {
  const { create } = setup();
  const broken = { ...drawnPlan, walls: [...drawnPlan.walls, { id: "wall-x", start: [1, 1], end: [9, 1], openings: [] }] };
  const res = await create({ planKey: "custom", customPlan: broken, items: [] });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /間取りの形が不正です/);
});

test("図面に知らない項目が付いていたら 400(黙って保存しない)", async () => {
  const { create } = setup();
  const res = await create({ planKey: "custom", customPlan: { ...drawnPlan, secret: 1 }, items: [] });
  assert.equal(res.statusCode, 400);
});

test("大きすぎる図面(JSON で 100,000 文字より多い)は、形を確かめる前に 400", async () => {
  const { create } = setup();
  const huge = { ...drawnPlan, walls: [...drawnPlan.walls, ...Array.from({ length: 2000 }, (_, i) => ({ id: `wall-extra-${i}`, start: [0.5, 0.5], end: [1.5, 0.5], openings: [] }))] };
  assert.ok(JSON.stringify(huge).length > 100_000);
  const res = await create({ planKey: "custom", customPlan: huge, items: [] });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /大きすぎます/);
});

test("図面の部屋からはみ出す家具は 400", async () => {
  const { create } = setup();
  const res = await create({ planKey: "custom", customPlan: drawnPlan, items: [{ ...sofa, x: 2.9 }] });
  assert.equal(res.statusCode, 400);
  assert.match(res.json.error, /家具の配置が不正です/);
});

test("change-plan でプリセットから図面の間取りに変えると customPlan が保存され、planVersion が上がる", async () => {
  const { create, op, get } = setup();
  const { id } = (await create({ planKey: "studio", items: [] })).json;
  const res = await op(id, { type: "change-plan", planKey: "custom", customPlan: drawnPlan, items: [sofa] });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json.planKey, "custom");
  assert.equal(res.json.planVersion, 1);
  assert.deepEqual(res.json.customPlan, drawnPlan);
  assert.deepEqual((await get(id)).json, res.json);
});

test("change-plan で図面からプリセットに戻すと customPlan は消える", async () => {
  const { create, op, db } = setup();
  const { id } = (await create({ planKey: "custom", customPlan: drawnPlan, items: [] })).json;
  const res = await op(id, { type: "change-plan", planKey: "studio", items: [sofa] });
  assert.equal(res.statusCode, 200);
  assert.equal("customPlan" in res.json, false);
  assert.equal("customPlan" in db.rows.get(id), false);
});

test("図面の間取りで仕切り壁を足すと壁が増え、消すと壁も消える", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "custom", customPlan: drawnPlan, items: [] })).json;
  const added = await op(id, { type: "add", item: partition });
  assert.equal(added.statusCode, 200);
  const wallItem = added.json.items.find((i) => i.id === "part-1");
  assert.equal(wallItem.wallId, "wall-part-1");
  assert.equal(added.json.customPlan.walls.length, 5);
  const removed = await op(id, { type: "remove", id: "part-1" });
  assert.equal(removed.json.customPlan.walls.length, 4);
  assert.equal(removed.json.items.length, 0);
});

test("図面の間取りでも家具の移動ができる", async () => {
  const { create, op } = setup();
  const { id } = (await create({ planKey: "custom", customPlan: drawnPlan, items: [sofa] })).json;
  const res = await op(id, { type: "update", id: "sofa-1", patch: { x: 1, z: 0.5 } });
  assert.equal(res.statusCode, 200);
  const moved = res.json.items.find((i) => i.id === "sofa-1");
  assert.equal(moved.x, 1);
  assert.equal(moved.z, 0.5);
});

test('北の方向を含む図面を欠落なく保存し、未設定と0度を区別する', async () => {
  const { create, get } = setup();
  for (const north of [0, 90, 359.5]) {
    const customPlan = { ...drawnPlan, north };
    const created = await create({ planKey: 'custom', customPlan, items: [] });
    assert.equal(created.statusCode, 201);
    assert.equal((await get(created.json.id)).json.customPlan.north, north);
  }
  const unset = await create({ planKey: 'custom', customPlan: drawnPlan, items: [] });
  assert.equal(Object.hasOwn(unset.json.customPlan, 'north'), false);
});

test('図面の範囲外・文字列・nullの北方向を拒否する', async () => {
  const { create } = setup();
  for (const north of [-1, 360, '90', null]) {
    const response = await create({ planKey: 'custom', customPlan: { ...drawnPlan, north }, items: [] });
    assert.equal(response.statusCode, 400);
  }
});

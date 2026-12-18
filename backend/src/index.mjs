// Syncterior 共同編集 API(REST と WebSocket の両方)
// 仕様: frontend/docs/collaboration-api.md
//   REST(Lambda syncterior-api-rooms):
//     POST /rooms                  部屋を作る
//     GET  /rooms/{id}             部屋を取得する
//     POST /rooms/{id}/operations  操作を1つ適用する
//   WebSocket(Lambda syncterior-ws-handler、接続・配信は ws-handler.mjs):
//     createRoom / joinRoom / sendOperation で、下の同じ処理(makeRoomService)を使う
// どちらの Lambda にも同じ zip を上げる。handler が届いたイベントを見て振り分ける。
// 部屋1つを DynamoDB の1行として保存し、revision を使った条件付き書き込みで
// 同時に更新しても変更が消えないようにしている。
//
// 2026-12-07 版: フロント main 81ca161 に合わせた
//   - 家具の種類を 8 → 17 種類(ラグ・窓・観葉植物など)
//   - 家具のサイズ変更(w / d / h)と、壁付け家具の取付高さ(mountY)
//   - 家具の flat / wallMount / mountY を保存する(前は黙って捨てていた)
//   - 部屋メモ(memo、最大 2000 文字)と set-memo 操作(BE-16)
//   - 操作の適用は、フロントと同じ room-rules.mjs(utils/room-state.js をまとめたもの)を使う
//
// 2026-12-16 版: 図面で描いた間取り(planKey: custom)を受け付ける(BE-11 のサーバー側)
//   - 部屋の作成と change-plan で、間取りの形(customPlan)を受け取って保存し、スナップショットで返す
//   - 形の確かめは、フロントと同じ isFloorPlan / isRoomLayout(room-rules.mjs)を使う
//   - 仕切り壁(partition / doorwall)と、その項目(wallBacked / wallId)を受け付ける
//   - customPlan は JSON で 100,000 文字まで(DynamoDB の 1 行 400KB・WebSocket の 1 通 128KB に収めるため)
//
// 2026-12-16 版その 2: WebSocket(大坪さんの syncterior-ws-handler)からも同じ処理を使う
//   - 部屋の作成・取得・操作の適用を makeRoomService にまとめ、REST と WebSocket で共有する
//   - WebSocket 側の接続・配信・人数通知は ws-handler.mjs(大坪さんの版をもとに移した)
//   - 表の名前は TABLE_NAME → ROOMS_TABLE → syncterior-rooms の順に使う
import { randomBytes } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import { z } from "zod";
import {
  applyRoomOperation,
  CUSTOM_PLAN_KEY,
  hasImportedFurniture,
  isFloorPlan,
  isRoomLayout,
  MAX_ROOM_MEMO_LENGTH,
  plans,
} from "./room-rules.mjs";

const TABLE = process.env.TABLE_NAME || process.env.ROOMS_TABLE || "syncterior-rooms";

// ---- CORS(許可するオリジンだけに返す) ----
const ALLOWED_ORIGINS = [
  "https://syncterior.vercel.app",
  "http://localhost:5173",
];
const corsHeaders = (event) => {
  const origin = event.headers?.origin ?? event.headers?.Origin;
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin)
      ? origin
      : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    Vary: "Origin",
  };
};

const MAX_ITEMS = 200;

// ---- 入力の検品(Zod) ----
// ここでは「形」だけを見る。重なり・はみ出し・壁付けなどの決まりは、
// 操作を適用したあとに isRoomSnapshot(フロントと同じ判定)で確かめる。
// 部屋の中心が原点なので、x / z のマイナスは正常。
const num = z.number().refine((v) => Number.isFinite(v) && Math.abs(v) < 10000, {
  message: "数値が不正です",
});
const positive = num.refine((v) => v > 0, { message: "0 より大きい値にしてください" });
const itemId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const color = z.string().regex(/^#[\da-f]{6}$/i);
const memo = z.string().max(MAX_ROOM_MEMO_LENGTH, {
  message: `メモは ${MAX_ROOM_MEMO_LENGTH} 文字以内で入力してください`,
});

// 共有で使える家具(frontend/src/features/room-planner/data/catalog.js)。
// partition / doorwall(仕切り壁)は図面の間取り(custom)専用で、wallBacked: true と wallId を持つ。
// どの間取りで使えるかは、あとの isRoomLayout で確かめる。model は取り込んだ家具なので、共有ではまだ使えない。
const ItemSchema = z
  .object({
    id: itemId,
    type: z.enum(["sofa", "bed", "table", "desk", "chair", "tv", "fridge", "lamp", "rug", "carpet", "window", "frame", "plant", "washing", "floor", "hallfloor", "outlet", "tvstand", "tablelamp", "aircon", "vacuum", "fan", "humidifier", "microwave", "speaker", "books", "clock", "monitor", "laptop", "desktop", "keyboard", "shelf", "partition", "doorwall", "door", "glassdoor"]),
    name: z.string().max(80),
    w: positive,
    d: positive,
    h: positive,
    color,
    x: num,
    z: num,
    rot: num,
    flat: z.boolean().optional(),
    wallMount: z.boolean().optional(),
    mountY: num.optional(),
    surface: z.boolean().optional(),
    tabletop: z.boolean().optional(),
    variant: z.string().max(40).optional(),
    shelfLevel: z.number().int().min(-1).max(20).optional(),
    open: z.boolean().optional(),
    wallBacked: z.literal(true).optional(),
    wallId: itemId.optional(),
  })
  // 知らない項目は黙って捨てずに断る(フロントが項目を足したら、ここにも足す)
  .strict();

const planKey = z.enum([...Object.keys(plans), CUSTOM_PLAN_KEY], {
  message: "この間取りは共有できません",
});

// 図面で描いた間取りの形(壁・床・ドア・窓・部屋名など)。中身の細かい確かめは、
// フロントと同じ isFloorPlan に任せる(知らない項目もそこで断られる)。
const MAX_CUSTOM_PLAN_CHARS = 100_000;
const customPlan = z.unknown().superRefine((plan, ctx) => {
  const size = JSON.stringify(plan ?? null).length;
  if (size > MAX_CUSTOM_PLAN_CHARS) {
    ctx.addIssue({ code: "custom", message: "間取りのデータが大きすぎます(壁や注釈を減らしてください)" });
  } else if (!isFloorPlan(plan)) {
    ctx.addIssue({ code: "custom", message: "間取りの形が不正です" });
  }
});
// custom のときは customPlan が必ず要る。プリセットのときは送らない。
const planWithShape = (value, ctx) => {
  const isCustom = value.planKey === CUSTOM_PLAN_KEY;
  if (isCustom && value.customPlan === undefined) {
    ctx.addIssue({ code: "custom", path: ["customPlan"], message: "図面の間取りには customPlan が必要です" });
  }
  if (!isCustom && value.customPlan !== undefined) {
    ctx.addIssue({ code: "custom", path: ["customPlan"], message: "プリセットの間取りに customPlan は送れません" });
  }
};
const ItemsSchema = z
  .array(ItemSchema)
  .max(MAX_ITEMS, { message: `家具は ${MAX_ITEMS} 点までです` })
  .refine((items) => new Set(items.map((i) => i.id)).size === items.length, {
    message: "家具の ID が重複しています",
  });

const CreateRoomSchema = z
  .object({ planKey, customPlan: customPlan.optional(), items: ItemsSchema, memo: memo.optional() })
  .superRefine(planWithShape);

const OperationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add"), item: ItemSchema }),
  z.object({
    type: z.literal("update"),
    id: itemId,
    patch: z
      .object({
        x: num.optional(),
        z: num.optional(),
        color: color.optional(),
        w: positive.optional(),
        d: positive.optional(),
        h: positive.optional(),
        mountY: num.optional(),
        variant: z.string().max(40).optional(),
        shelfLevel: z.number().int().min(-1).max(20).optional(),
        open: z.boolean().optional(),
      })
      .strict()
      .refine((p) => Object.keys(p).length > 0, { message: "変更する項目がありません" }),
    slideAlongWalls: z.boolean().optional(),
  }),
  z.object({ type: z.literal("rotate"), id: itemId }),
  z.object({ type: z.literal("remove"), id: itemId }),
  z
    .object({
      type: z.literal("change-plan"),
      planKey,
      customPlan: customPlan.optional(),
      items: ItemsSchema,
      memo: memo.optional(),
    })
    .superRefine(planWithShape),
  z.object({ type: z.literal("set-memo"), memo }),
]);

const CommandSchema = z.object({
  id: z.string().min(1).max(100),
  planVersion: z.number().int().min(0),
  operation: OperationSchema,
});

export const ROOM_ID = /^[a-zA-Z0-9_-]{32}$/;

// ---- 共通の部品 ----
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// フロントに返す形(スナップショット)だけを取り出す。
// memo がない古い部屋は空文字として返す。customPlan は図面の間取りのときだけ付ける。
const toSnapshot = (room) => ({
  id: room.id,
  revision: room.revision,
  planVersion: room.planVersion,
  planKey: room.planKey,
  ...(room.planKey === CUSTOM_PLAN_KEY ? { customPlan: room.customPlan } : {}),
  memo: room.memo ?? "",
  items: room.items,
  appliedOperationIds: room.appliedOperationIds,
});

// 保存してよい部屋か。フロントの isRoomSnapshot と同じ判定から「custom は断る」を
// 外したもの(フロントの共有ガードは BE-11 のフロント側の作業で外す)。
const isSharedSnapshot = (value) =>
  isRoomLayout(value) &&
  !hasImportedFurniture(value) &&
  ROOM_ID.test(value.id) &&
  Number.isSafeInteger(value.revision) &&
  value.revision >= 0 &&
  Number.isSafeInteger(value.planVersion) &&
  value.planVersion >= 0 &&
  Array.isArray(value.appliedOperationIds) &&
  value.appliedOperationIds.every((id) => typeof id === "string");

const LAYOUT_ERROR = "家具の配置が不正です(重なっている、部屋からはみ出している、など)";

const parseJson = (text) => {
  try {
    return JSON.parse(text ?? "{}");
  } catch {
    throw new HttpError(400, "JSON の形式が正しくありません");
  }
};

const parseInput = (input, schema) => {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new HttpError(400, `入力が不正です(${first.path.join(".") || "全体"}: ${first.message})`);
  }
  return parsed.data;
};

// ---- 部屋の処理(REST と WebSocket で共通)----
// どれも、うまくいけばスナップショットを返し、だめなら HttpError を投げる。
export const makeRoomService = (send) => {
  const NOT_FOUND = "部屋が見つかりません。リンクを確認してください。";
  const getRoom = async (id) => {
    if (typeof id !== "string" || !ROOM_ID.test(id)) throw new HttpError(404, NOT_FOUND);
    const out = await send(new GetCommand({ TableName: TABLE, Key: { id }, ConsistentRead: true }));
    if (!out.Item) throw new HttpError(404, NOT_FOUND);
    return out.Item;
  };

  const createRoom = async (input) => {
    const { planKey, customPlan, items, memo = "" } = parseInput(input, CreateRoomSchema);
    const now = new Date().toISOString();
    const room = {
      id: randomBytes(24).toString("base64url"), // 32 文字の推測できない ID
      revision: 0,
      planVersion: 0,
      planKey,
      ...(planKey === CUSTOM_PLAN_KEY ? { customPlan } : {}),
      memo,
      items,
      appliedOperationIds: [],
      createdAt: now,
      updatedAt: now,
    };
    // 家具の重なり・はみ出しなどを、フロントと同じ決まりで確かめる
    if (!isSharedSnapshot(toSnapshot(room))) throw new HttpError(400, LAYOUT_ERROR);
    await send(
      new PutCommand({
        TableName: TABLE,
        Item: room,
        ConditionExpression: "attribute_not_exists(id)",
      })
    );
    return toSnapshot(room);
  };

  const applyCommand = async (roomId, input) => {
    const command = parseInput(input, CommandSchema);
    // 他の人と同時に書き込んで負けたら、読み直してやり直す(最大5回)
    for (let attempt = 0; attempt < 5; attempt++) {
      const room = await getRoom(roomId);

      // 同じ操作 ID の再送は、二重に適用せずに今の状態を返す
      if (room.appliedOperationIds.includes(command.id)) return toSnapshot(room);

      // 古い間取りに対する操作は適用しない
      if (command.planVersion !== room.planVersion) {
        throw new HttpError(409, "間取りが変更されたため、操作を適用できませんでした。", {
          snapshot: toSnapshot(room),
        });
      }

      // フロントと同じ関数で操作を適用する。決まりに合わない操作(重なる移動など)は、
      // フロントと同じく「何もせずに確定」になる。
      const applied = applyRoomOperation(
        {
          planKey: room.planKey,
          ...(room.planKey === CUSTOM_PLAN_KEY ? { customPlan: room.customPlan } : {}),
          memo: room.memo ?? "",
          items: room.items,
        },
        command.operation
      );
      // 仕切り壁の追加・削除や間取りの置き換えで customPlan が変わる。プリセットに戻したら消す。
      const { customPlan: _previousPlan, ...rest } = room;
      const next = {
        ...rest,
        ...(applied.planKey === CUSTOM_PLAN_KEY ? { customPlan: applied.customPlan } : {}),
        planKey: applied.planKey,
        memo: applied.memo ?? "",
        items: applied.items,
        planVersion: command.operation.type === "change-plan" ? room.planVersion + 1 : room.planVersion,
        revision: room.revision + 1,
        appliedOperationIds: [...room.appliedOperationIds, command.id],
        updatedAt: new Date().toISOString(),
      };
      // 間取りの置き換えで家具が重なっている、などをここで断る
      if (!isSharedSnapshot(toSnapshot(next))) throw new HttpError(400, LAYOUT_ERROR);

      try {
        await send(
          new PutCommand({
            TableName: TABLE,
            Item: next,
            ConditionExpression: "revision = :r",
            ExpressionAttributeValues: { ":r": room.revision },
          })
        );
        return toSnapshot(next);
      } catch (e) {
        if (e.name !== "ConditionalCheckFailedException") throw e;
        // 他の人が先に書いた。ループの先頭で読み直す
      }
    }
    throw new HttpError(503, "混み合っています。しばらくしてから再試行してください。");
  };

  return {
    createRoom,
    getSnapshot: async (id) => toSnapshot(await getRoom(id)),
    applyCommand,
  };
};

// ---- REST の入口 ----
export const makeHandler = (send) => {
  const rooms = makeRoomService(send);

  return async (event) => {
    const headers = corsHeaders(event);
    const reply = (statusCode, body) => ({
      statusCode,
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };

    try {
      const route = `${event.httpMethod} ${event.resource}`;
      const roomId = event.pathParameters?.id;
      if (roomId !== undefined && !ROOM_ID.test(roomId)) {
        throw new HttpError(404, "部屋が見つかりません。リンクを確認してください。");
      }

      switch (route) {
        case "POST /rooms":
          return reply(201, await rooms.createRoom(parseJson(event.body)));
        case "GET /rooms/{id}":
          return reply(200, await rooms.getSnapshot(roomId));
        case "POST /rooms/{id}/operations":
          return reply(200, await rooms.applyCommand(roomId, parseJson(event.body)));
        default:
          throw new HttpError(404, "対応していないパスです");
      }
    } catch (e) {
      if (e instanceof HttpError) return reply(e.status, { error: e.message, ...e.extra });
      console.error(e);
      return reply(500, { error: "サーバーエラーが発生しました。" });
    }
  };
};

// ---- Lambda の入口 ----
// WebSocket のイベントには requestContext.connectionId がある。なければ REST。
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const send = (command) => ddb.send(command);
const restHandler = makeHandler(send);
let wsHandler;
export const handler = async (event) => {
  if (event?.requestContext?.connectionId) {
    // WebSocket 用の部品は、WebSocket の Lambda で呼ばれたときだけ読み込む
    wsHandler ??= await (await import("./ws-handler.mjs")).makeDefaultWsHandler(makeRoomService(send), send);
    return wsHandler(event);
  }
  return restHandler(event);
};

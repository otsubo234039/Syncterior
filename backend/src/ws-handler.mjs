// Syncterior 共同編集 API(WebSocket)
// Lambda syncterior-ws-handler(API syncterior-websocket のすべてのルート)で動く。
// 接続・配信・人数通知は、大坪さんの syncterior-ws-handler(2026-12-16 時点の AWS の版)をもとにしている。
// 部屋の中身(作成・取得・操作の適用)は、REST と同じ makeRoomService(index.mjs)を使う。
//   - 入力の形を Zod で確かめ、家具の重なり・はみ出しなどはフロントと同じ判定で確かめる
//   - メモ(memo)と図面の間取り(customPlan)も保存して返す
//   - revision を使った条件付き書き込みで、同時に操作しても変更が消えない
//   - 古い間取り(planVersion)への操作は 409 で断り、今の部屋を返す
//
// メッセージの形(frontend/src/features/room-planner/api/room-api.js):
//   送る: { action: "createRoom", requestId, room: { planKey, items, memo, customPlan? } }
//         { action: "joinRoom", requestId?, roomId }
//         { action: "sendOperation", requestId, roomId, command: { id, planVersion, operation } }
//         { action: "ping" }
//   返す: { type: "response", requestId, data: スナップショット }
//         { type: "error", requestId, status, error, snapshot? }
//         { type: "state", data: スナップショット }   … 同じ部屋の人へ
//         { type: "presence", participants: 人数 }     … 同じ部屋の人へ
//         { type: "pong" }

import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { HttpError } from "./index.mjs";

const CONNECTIONS_TABLE = process.env.CONNECTIONS_TABLE || "syncterior-connections";
const ROOM_INDEX = "roomId-index";

// rooms: makeRoomService の戻り値 / send: DynamoDB に送る関数
// post(event, connectionId, payload): 1 人に送る。相手がもういない(410)なら false を返す
export const makeWsHandler = ({ rooms, send, post }) => {
  // 1 人へ送る。もういない接続は、接続の表から消す
  const sendTo = async (event, connectionId, payload) => {
    const delivered = await post(event, connectionId, payload);
    if (!delivered) {
      await send(new DeleteCommand({ TableName: CONNECTIONS_TABLE, Key: { connectionId } }));
    }
    return delivered;
  };

  const connectionsIn = async (roomId) => {
    const res = await send(
      new QueryCommand({
        TableName: CONNECTIONS_TABLE,
        IndexName: ROOM_INDEX,
        KeyConditionExpression: "roomId = :r",
        ExpressionAttributeValues: { ":r": roomId },
      })
    );
    return res.Items || [];
  };

  // 同じ部屋の全員(exclude 以外)へ送る
  const broadcastToRoom = async (event, roomId, payload, exclude = null) => {
    const connections = await connectionsIn(roomId);
    await Promise.all(
      connections
        .filter((c) => c.connectionId !== exclude)
        .map((c) => sendTo(event, c.connectionId, payload))
    );
  };

  // 参加人数を同じ部屋の全員へ知らせる
  const broadcastPresence = async (event, roomId) => {
    const connections = await connectionsIn(roomId);
    if (connections.length === 0) return;
    await Promise.all(
      connections.map((c) =>
        sendTo(event, c.connectionId, { type: "presence", participants: connections.length })
      )
    );
  };

  const reply = (event, requestId, data) =>
    sendTo(event, event.requestContext.connectionId, { type: "response", requestId, data });

  const replyError = (event, requestId, error) => {
    const known = error instanceof HttpError;
    if (!known) console.error("WebSocket Error:", error);
    return sendTo(event, event.requestContext.connectionId, {
      type: "error",
      requestId,
      status: known ? error.status : 500,
      error: known ? error.message : "サーバーエラーが発生しました。",
      ...(known ? error.extra : {}),
    });
  };

  return async (event) => {
    const { routeKey, connectionId } = event.requestContext;

    // 1. $connect: 接続を登録
    if (routeKey === "$connect") {
      await send(new PutCommand({ TableName: CONNECTIONS_TABLE, Item: { connectionId, connectedAt: Date.now() } }));
      return { statusCode: 200 };
    }

    // 2. $disconnect: 接続を消して、残った人に人数を知らせる
    if (routeKey === "$disconnect") {
      const existing = await send(new GetCommand({ TableName: CONNECTIONS_TABLE, Key: { connectionId } }));
      await send(new DeleteCommand({ TableName: CONNECTIONS_TABLE, Key: { connectionId } }));
      if (existing.Item?.roomId) await broadcastPresence(event, existing.Item.roomId);
      return { statusCode: 200 };
    }

    let body;
    try {
      body = JSON.parse(event.body ?? "{}");
    } catch {
      await replyError(event, undefined, new HttpError(400, "JSON の形式が正しくありません"));
      return { statusCode: 200 };
    }
    const { requestId } = body;

    try {
      // 3. ping: 何もしない時間に切れないようにする
      if (routeKey === "ping") {
        await sendTo(event, connectionId, { type: "pong" });
        return { statusCode: 200 };
      }

      // 4. createRoom: 部屋を作る(作った人は、このあと joinRoom で部屋に入る)
      if (routeKey === "createRoom") {
        await reply(event, requestId, await rooms.createRoom(body.room));
        return { statusCode: 200 };
      }

      // 5. joinRoom: 部屋を読み、接続に roomId を付け、今の部屋と人数を送る
      if (routeKey === "joinRoom") {
        const snapshot = await rooms.getSnapshot(body.roomId);
        await send(
          new UpdateCommand({
            TableName: CONNECTIONS_TABLE,
            Key: { connectionId },
            UpdateExpression: "SET roomId = :r",
            ExpressionAttributeValues: { ":r": snapshot.id },
          })
        );
        if (requestId) await reply(event, requestId, snapshot);
        // room-session.js は最初の state を受け取って「接続中」に切り替わるので、必ず送る
        await sendTo(event, connectionId, { type: "state", data: snapshot });
        await broadcastPresence(event, snapshot.id);
        return { statusCode: 200 };
      }

      // 6. sendOperation: 操作を確かめて保存し、送った人には response、ほかの人には state を送る
      if (routeKey === "sendOperation") {
        const snapshot = await rooms.applyCommand(body.roomId, body.command);
        await reply(event, requestId, snapshot);
        await broadcastToRoom(event, snapshot.id, { type: "state", data: snapshot }, connectionId);
        return { statusCode: 200 };
      }

      return { statusCode: 400, body: "Unknown route" };
    } catch (error) {
      await replyError(event, requestId, error);
      return { statusCode: 200 };
    }
  };
};

// AWS で動くときの組み立て。送り先は、届いたイベントのドメインとステージから作る(dev / prod 共通)
export const makeDefaultWsHandler = async (rooms, send) => {
  const { ApiGatewayManagementApiClient, PostToConnectionCommand } = await import(
    "@aws-sdk/client-apigatewaymanagementapi"
  );
  const clients = new Map();
  const post = async (event, connectionId, payload) => {
    const { domainName, stage } = event.requestContext;
    const endpoint = `https://${domainName}/${stage}`;
    if (!clients.has(endpoint)) clients.set(endpoint, new ApiGatewayManagementApiClient({ endpoint }));
    try {
      await clients.get(endpoint).send(
        new PostToConnectionCommand({ ConnectionId: connectionId, Data: Buffer.from(JSON.stringify(payload)) })
      );
      return true;
    } catch (err) {
      if (err.statusCode === 410 || err.$metadata?.httpStatusCode === 410 || err.name === "GoneException") return false;
      throw err;
    }
  };
  return makeWsHandler({ rooms, send, post });
};

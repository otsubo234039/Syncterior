# バックエンド

APIや永続保存など、サーバー側の実装を配置するディレクトリです。

実装項目・未決定事項・完了条件は[バックエンド未実装項目・引き継ぎ](docs/implementation-backlog.md)を参照してください。実装や仕様変更時には、この一覧も更新します。各項目の実装Issueも同じ一覧で追跡し、新たなバックエンド対応が必要と判明した場合は既存Issueを確認して不足分を起票します。

## 図面の任意の方位（#48）

`customPlan.north`は図面の上を0度として時計回り、0以上360未満の有限数です。省略は未設定で、0度と区別します。`room-rules.mjs`の再生成でフロントと同じ検証を行い、作成・取得で維持します。素材画像（#98）はIndexedDBに保存する個人データで、APIへ送信しません。詳細は[素材画像と方位](../frontend/docs/surface-import-and-north.md)を参照してください。

## 共同編集API（/rooms とWebSocket）

部屋の作成・取得・操作を受け付けるAPIです。REST（`/rooms`）とWebSocketの2つの入口があり、部屋の中身の処理（`src/index.mjs`の`makeRoomService`）は共通です。AWS上で動いているLambda関数のコードを`src/`に置いています。仕様は[共同編集APIの接続仕様](../frontend/docs/collaboration-api.md)です。

本番の画面（#154以降）はWebSocketだけを使います。RESTはテスト・確認用に残しています。

| 部品 | 名前・設定 |
| --- | --- |
| API Gateway（REST） | `syncterior-api`のステージ`dev`。`POST /rooms`、`GET /rooms/{id}`、`POST /rooms/{id}/operations`（すべてLambdaプロキシ統合、認可なし） |
| Lambda | `syncterior-api-rooms`（Node.js 22.x、メモリ256MB、タイムアウト10秒、環境変数`TABLE_NAME=syncterior-rooms`） |
| API Gateway（WebSocket） | `syncterior-websocket`（`zo813pr2c7`）のステージ`dev`。ルート選択式`$request.body.action`。`$connect`・`$disconnect`・`createRoom`・`joinRoom`・`sendOperation`・`ping`（`$connect`の認可なし） |
| Lambda（WebSocket） | `syncterior-ws-handler`（すべてのルート）。接続・配信・人数通知は`src/ws-handler.mjs`、部屋の中身はRESTと同じ処理 |
| DynamoDB | `syncterior-rooms`（パーティションキー`id`、オンデマンド）。部屋1つを1行に保存し、家具とメモも同じ行に入れる。RESTとWebSocketで同じ表 |
| DynamoDB（接続） | `syncterior-connections`（パーティションキー`connectionId`、インデックス`roomId-index`）。WebSocketの接続と、入っている部屋 |
| リージョン | 大阪（ap-northeast-3） |

できること:

- 部屋の作成・取得（プリセットの間取りと、図面で描いた間取り`planKey: custom`の両方）、操作`add`・`update`（位置・色・サイズ・取付高さ）・`rotate`・`remove`・`change-plan`・`set-memo`
- `revision`による条件付き書き込み（同時に書き込んで負けたら読み直して最大5回やり直し、だめなら503）
- 操作IDによる再送の重複排除、`planVersion`が古い操作は409と最新のsnapshotを返す
- 入力の形はZodで検証し、知らない項目は400で断る。家具の重なり・壁付けなどの決まりはフロントと同じ判定（`src/room-rules.mjs`）を使う
- 図面で描いた間取りは、作成と`change-plan`で形（`customPlan`）を受け取り、同じ行に保存してsnapshotで返す。形の確かめはフロントと同じ`isFloorPlan`・`isRoomLayout`。`customPlan`はJSONで100,000文字まで（DynamoDBの1行400KB・WebSocketの1通128KBに収めるため。取込図面の例は約6,000文字）。仕切り壁（`partition`・`doorwall`）の追加・削除で壁も増減する
- 許可するオリジンは`https://syncterior.vercel.app`と`http://localhost:5173`（REST）
- WebSocketでは、`createRoom`・`joinRoom`・`sendOperation`の返事を`{type: "response", requestId, data}`、失敗を`{type: "error", requestId, status, error, snapshot?}`で返し、同じ部屋のほかの人へ`state`、全員へ`presence`（人数）を送る。もういない接続（410）は接続の表から消す

まだできないこと:

- 図面で描いた間取りの共有（BE-11 / [#43](https://github.com/otsubo234039/Syncterior/issues/43)）は、サーバー側（RESTとWebSocket）の検証・保存・配信だけ実装済み（2026-12-16）。フロントの共有ガード（`room-sharing.jsx`・`room-session.js`・`room-state.js`の`isRoomSnapshot`）を外す作業は未対応
- WebSocketの接続時のログイン確認（オーソライザー）はない
- 取り込んだ家具（`model`）は受け付けない
- リアルタイム配信（`/rooms/{id}/events`）はこのLambdaにはない。WebSocketでの配信はBE-05
- ログイン必須・作成者だけ編集などの権限はBE-07で方針待ち。今は部屋のIDを知っていれば誰でも読み書きできる

本番のVercelには`VITE_ROOM_API_URL`をまだ設定していません。配信がないまま設定すると共有画面が「切断中」で止まるため、配信ができてから設定します。

### ファイル

- `src/index.mjs`: Lambdaの本体（ハンドラー`index.handler`）
- `src/room-rules.mjs`: フロントの`utils/room-state.js`・`floor-plan.js`・`imported-furniture.js`と`data/plans.js`をesbuildでまとめた**自動生成**のコピー。手で直さない
- `scripts/build-room-rules.mjs`: `room-rules.mjs`を作り直すスクリプト
- `test/rooms-api.test.mjs`: 自動テスト。DynamoDBの代わりにメモリ内の仮のDBを使うので、AWSには接続しない

`room-rules.mjs`はフロントのコードのコピーです。実行時にフロントのファイルをimportするわけではありませんが、サーバーとフロントで同じ判定を使うためにこの方式にしています。フロントで家具の種類や項目、操作の決まりを変えたら、`npm run check:rules`で差が出ます。そのときは`npm run build:rules`で作り直し、`src/index.mjs`の検品（`ItemSchema`と`update`の`patch`）も合わせて直してからLambdaへ上げてください。

### テスト

```sh
cd backend
npm install
npm test
npm run check:rules
```

Windowsで`npm`が使えない場合は`npm.cmd`を使います。`npm test`はAWSに接続しないので、何度実行しても料金やデータに影響しません。GitHub Actionsではまだ実行していません。

### Lambdaへの反映

GitHubにpushしてもLambdaは自動では更新されません（BE-08で自動化を検討）。手で更新する手順:

1. `cd backend`で`npm ci --omit=dev`を実行し、`node_modules`を`zod`だけにする
2. `src/index.mjs`、`src/ws-handler.mjs`、`src/room-rules.mjs`、`package.json`、`package-lock.json`、`node_modules/`をzipにまとめる。`index.mjs`がzipの一番上に来るようにする（`src/`フォルダごと入れない）。Windowsなら`tar.exe -a -cf ..\..\rooms.zip -C src index.mjs ws-handler.mjs room-rules.mjs -C .. package.json package-lock.json node_modules`
3. **同じzip**を、AWSコンソールのLambda `syncterior-api-rooms`（REST）と`syncterior-ws-handler`（WebSocket）の両方で「更新 ▼ → .zip ファイルから更新」。`index.mjs`の`handler`が、届いたイベントに`connectionId`があればWebSocket、なければRESTとして処理する。zipから更新した場合はDeployは不要
4. 更新前に「ダウンロード ▼ → ファンクションコード .zip をダウンロード」で今のコードを保存しておくと、同じ方法で元に戻せる

AWSのLambda実行環境（Node.js 22.x）には`@aws-sdk`（`client-apigatewaymanagementapi`を含む）が含まれているため、zipには入れません（`devDependencies`はテスト用）。表の名前は環境変数`TABLE_NAME`、なければ`ROOMS_TABLE`、なければ`syncterior-rooms`を使います。

## その他

- `src/`: サーバー側のソースコード
- 環境変数を使用する場合は、値を含まない `.env.example` を配置し、実際の値は Git 管理対象外の `.env` で管理します。今のLambdaは`TABLE_NAME`だけをAWSの設定で持ち、`.env`は使いません。
- フロントエンドとは HTTP API を介して接続します。

画像から家具GLBを作成するフロントUIは未接続の試作です。Meshy／Tripoの選定と生成API・接続実装はBE-13 / [#79](https://github.com/otsubo234039/Syncterior/issues/79)で追跡します。[フロント接続口](../frontend/docs/furniture-generation-ui.md)を参照し、既存のGemini案やサンプルの表示確認と実サービスの結合を区別してください。

図面モード（#19/#50）の作図・画像変換・図面保存はブラウザ内で完結します。画像変換と手動作図の形状の共有はBE-11 / #43で追跡し、独立図面のサーバーCRUDは未実装です。今後の家具グループ操作に必要な追加APIと競合処理はBE-12 / #55へ記録しています。どちらも実サーバーとの結合は未確認です。

#105の名前付き家具配置保存は、現在ブラウザ内で動作します。個人用の一覧・取得・新規保存の非同期インターフェースは[保存APIの接続仕様](../frontend/docs/saved-layouts-api.md)を参照してください。DB・認証・モデル原本の永続化・HTTP接続はBE-15 / [#108](https://github.com/otsubo234039/Syncterior/issues/108)で追跡します。共有部屋API（BE-02 / #33）とは別で、サーバー実装・実結合は未確認です。

#52の部屋名・面積・寸法線は、図面の任意の`annotations`として個人保存・JSON入出力に対応します。注釈を含む図面のサーバー保存・同期は引き続きBE-11 / #43の未実装項目です。[注釈仕様](../frontend/docs/drawing-annotations.md)とバックログを参照してください。画像の部屋名OCRは#130で別途追跡し、方式は未選定です。

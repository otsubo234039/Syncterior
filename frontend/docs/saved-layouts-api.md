# 名前付き家具配置の保存・読み込み（#105）

## 実装済みの範囲

「3D・家具配置」の「名前を付けて配置を保存」で1〜80文字の名前を付け、複数の配置を保存します。「保存した配置を読み込む」で床・壁・開口・家具の位置と回転を2Dプレビューし、選択後に読み込みます。読み込みは現在の間取り・家具・床壁の設定を置き換えます。図面モードの単独保存とは別の操作です。共有中は利用できません。

既定の保存先はこのブラウザのlocalStorage（`syncterior.saved-layouts`、`{version:1,layouts:SavedLayout[]}`）です。自動保存・単独図面保存とキーを分け、同名も別IDの新規保存とします。上書き・名前変更・削除は今回の対象外です。最大50件、一覧JSONは1,000万文字、1配置のdocumentは下絵込み700万文字、room部分は100万文字までです。ブラウザの容量制限がこれより小さい場合もあります。別タブからの同時保存の原子性は保証しません。

名前付き配置の実バックエンド、保存APIの認証・認可、DB、端末間復元、HTTPアダプターは未実装です。実装の追跡はBE-15。既存の共有部屋API（BE-02 / #33）とは独立します。

## 接続インターフェース

`RoomPlanner`へ`layoutRepository`を渡すとブラウザ保存を置き換えます。接続実装は機能内の`api/`へ置き、`app`では公開入口`features/room-planner/index.js`から`RoomPlanner`を利用します。UIから直接HTTP・DB・認証方式を参照しません。未指定ならブラウザ内の保存が動作します。以下はJavaScriptの契約を説明する型表記です。

```ts
type RoomDocument = {
  version: 1 | 2 | 3;
  room: { planKey: 'studio' | '1ldk' | 'family' | 'custom';
    items: Furniture[]; customPlan?: FloorPlan };
  drawingId?: string;
  surfaces?: { floor: string; wall: string };
};
type SavedLayout = {
  id: string;          // 英数字・_・-、1〜80文字。共有room IDとは別
  name: string;        // 前後空白を除いた1〜80文字（JSのlength）
  createdAt: string;   // ISO 8601 UTC日時（Date.toISOString()形式）
  document: RoomDocument;
};
type LayoutRepository = {
  label: string; // 「このブラウザ」「アカウント」等、画面に表示する保存先
  list(options: { signal: AbortSignal }): Promise<SavedLayout[]>;
  get(id: string, options: { signal: AbortSignal }): Promise<SavedLayout>;
  create(input: { name: string; document: RoomDocument },
    options: { signal: AbortSignal }): Promise<SavedLayout>;
};
```

`list`は新しい順・最大50件、空なら`[]`を返します。現行UIは各配置のプレビューを作るためdocumentを含む一覧を要求します。ページングを導入するときは契約とUIを同時に拡張してください。`get`は読み込み確定時に再取得します。一覧表示時のキャッシュを無条件に適用しません。存在しないIDや別のIDの応答、不正な配置は拒否します。

`create`は新しいIDの保存です。既存配置の更新や共有部屋の作成を行いません。Promiseは永続保存が確定してから成功させ、失敗時は日本語の利用者向け`Error.message`でrejectしてください。UIは処理中の多重送信を防ぎ、自動再送しません。30秒のタイムアウト、閉じる、モード変更、配置や保存先の変更、アンマウントでsignalを中止し、遅れて返った結果を適用しません。アダプターはsignalをfetchにも渡してください。HTTP失敗・認証切れ等を成功扱いにしないでください。

中止はサーバーの保存取消を保証しません。応答消失後の再保存では二重作成の可能性があるため、本番アダプターで冪等キー・再試行の保持期間を決め、必要な契約拡張を行ってください。サーバー保存が成立したかは一覧を再取得して確認します。

## documentの共有ルール

`utils/local-room-storage.js`の`createRoomDocument`と`parseRoomDocument`を、自動保存と名前付き保存の共通シリアライズ・検証として使います。既存の第1版（プリセット）、第2版（custom形状）、第3版（取込家具）を維持します。床壁の旧プリセットは既存の移行規則で読みます。

- 家具はid/type/name/w/d/h/color/x/z/rot、およびモデルのassetId/modelUp/modelFrontを保持します。寸法はm、床はXZ面、家具中心は部屋中心が原点、回転はradです。詳細は`room-state.js`・`floor-plan.js`・`imported-furniture.js`を参照します。
- 家具の一意ID・上限200点・有限数・回転後の境界・凹形の床と壁・家具同士の重なりを検証します。辺の接触は許可します。不正なデータを切り詰めて別配置として適用しません。
- customPlanは床の多角形、壁端点、開口、壁ごとのthicknessRatioを保持します。drawingIdは同じ図面の修正時に家具を維持する関連付けです。読み込み時には図面の編集状態も合わせますが、独立した「図面を保存」の内容は上書きしません。
- 選択・カメラ・編集中の図面・変換前の画像・補正点・履歴・進捗・共有ID・revision・planVersion・未確定操作を含めません。保存するのは現在3Dへ反映済みの配置です。
- 第3版のassetIdはブラウザIndexedDB内のGLBを参照します。documentにGLB本体を入れません。同じブラウザでは参照を復元でき、原本が欠けていれば既存の外形と案内を表示します。DB接続時にローカル参照だけをサーバーへ保存して端末間復元対応済みにしてはいけません。モデル原本の永続化・権限・取得を決めるまでアダプターで第3版を理由付きで拒否するか、永続参照への変換と検証を実装してください。

下絵は任意の`image:{preview,width,height}`としてdocumentのエンベロープへ含めます（#167）。解析時の切り出し・縮小後のPNG data URLだけを保存し、形状や家具・共有snapshotへは混ぜません。画像は長辺1024px以下・data URL 600万文字以下で検証します。DBアダプターではこの任意フィールドの受入可否と容量制限を明示し、無断で切り捨てないでください。画像なしの既存documentも有効です。この700万文字上限はブラウザ保存用で、既存REST・WebSocket・DBのサイズ制限に収まる保証ではありません。サーバー対応（BE-15 / #108）では画像を別のオブジェクトとしてアップロードし、documentには安定した参照を持つ方式へ変換するか、対応前の画像付き保存を理由付きで拒否してください。既存の共同編集APIへ画像入りdocumentを送信してはいけません。

読み込みは検証後、個人sessionの`change-plan`として適用し、既存の個人操作通知から自動保存します。床壁・図面IDを先に揃え、自動保存との不一致を防ぎます。共有snapshotへは混ぜません。

## HTTP実装への対応案（未実装・採用要決定）

| 操作 | HTTP案 | 成功応答 |
| --- | --- | --- |
| list | GET /layouts | 200 `{layouts: SavedLayout[]}` |
| get | GET /layouts/:id | 200 `SavedLayout` |
| create | POST /layouts `{name,document}` | 201 `SavedLayout` |

アダプターでJSON外側を上記関数の戻り値へ変換します。400（不正入力）、401/403（認証・所有権）、404（不存在・期限切れ）、413（容量）、429（上限）、5xxを識別して日本語のエラーへ変換してください。サーバーも同等の配置検証を行い、所有者は認証済みリクエストから決め、入力の所有者IDを信頼しません。

認証方式、DB、URL設定、保存期間、削除、件数・容量制限、モデル原本、冪等キーはバックエンド実装時の決定事項です。公開ランタイム設定には秘密情報を置きません。共有APIやテスト専用APIを流用して本番保存済みと扱いません。

## 検証

`utils/__tests__/saved-layouts.test.js`で複数保存、名前・容量・不正データ・中止・保存領域拒否・既存形式の互換を確認します。`e2e/saved-layouts.spec.js`でデスクトップ・モバイル幅の名前入力、2Dプレビュー、読み込み・復元、空一覧、取消、保存失敗と再試行、不正な再取得を確認します。通常の`npm run test:unit --prefix frontend`・`npm run test:e2e --prefix frontend`に含まれます。実バックエンドの永続化・認証・端末間復元の検証ではありません。

2026-12-01のローカル検証では、本番ビルドとユニット22ファイルが成功しました。今回追加したUI10件（デスクトップ・モバイル各5件）と実WebGLの復元1件は、通常の全件実行内ですべて成功しています。通常全件は237/238件成功で、共有のデスクトップ幅1件がゲストの初回描画待機で失敗しました。トレース指定の個別再実行では共有の両画面幅2件が成功しましたが、全件実行時の失敗原因は未特定です。詳細は[検証記録](e2e-performance.md#名前付き配置保存の追加時1052026-12-01)を参照してください。CI・実バックエンド・実機での結合は未確認です。

PR作成時に最新main `3e3a7ee`へ載せ替え、本番ビルド・ユニット22ファイル・追加E2E11件を再確認し、すべて成功しました。上記237/238件の全件結果は載せ替え前の作業ベースの結果です。載せ替え後の全件実行とCIは未確認です。

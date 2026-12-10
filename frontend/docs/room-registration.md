# 部屋の登録・部屋名候補（#130 / #138）

画像解析後の先読みと選択時の位置照合は[先読みの実装](room-name-prefetch.md)、採用に至る比較は[UXの追加調査](room-name-ocr-ux-research.md)を参照してください。

## 操作

図面の「部屋を登録」を開くと、現在の図面の壁だけから部屋候補を検出します。背景画像の有無や画像解析の閉領域は、登録用の部屋候補へ使いません。「部屋候補」の選択欄は図上の番号に対応します。図上の候補をクリック・タップ、またはEnter/Spaceでも選べます。選択・点の追加・移動は上部の「元に戻す」「やり直す」で取り消せます。登録前の輪郭は図面の保存へ含めません。合わない場合は白い点をドラッグ・矢印キーで修正するか、「輪郭を描き直す」で図上に3〜64点を指定します。L字・斜めの輪郭もそのまま扱います。「候補を再検出」は入力中の部屋名と手動の輪郭を保持します。

10文字以内の部屋名を入力し、「この部屋を登録」で既存の注釈として確定します。登録後も同じ欄を開いたまま、部屋名と選択輪郭をリセットして次の部屋を登録できます。登録済みの部屋と面積が重なる候補は除外し、辺だけを共有する隣室は残します。登録・削除・Undo/Redoに追随して候補を更新します。登録済みの部屋は従来どおり名前・頂点の編集、Undo/Redo、削除、図面保存・JSON往復、3D表示へ反映できます。部屋名を入れずに作図へ戻る場合は「登録をやめる」を使います。空白の名前を保存するように注釈モデルを変更してはいません。

下絵がある場合は壁解析後から全図の部屋名を先読みし、部屋を選ぶと文字位置を輪郭と照合して候補ボタンで表示します。10文字を超えるOCR候補は表示しません。未完了時も手入力と登録を続けられます。候補を押すと部屋名欄へ入力します。認識結果だけでは入力欄を変更せず、入力中の名前も維持します。候補を選ぶ操作では入力済みの文字列も置き換えられます。元画像を保存しないため、図面を再読み込みした後にはOCRを実行できません。

UIは関連する操作だけを「部屋を登録」の中へ開く段階的な表示とし、輪郭・部屋名を`fieldset/legend`でまとめています。数十個の候補ボタンを常設せず、ネイティブの選択欄、明示したラベル、キーボード操作、`role=status`による処理状態の通知を使います。[W3Cのフォームラベル](https://www.w3.org/WAI/tutorials/forms/labels/)と[APGのDisclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)を参照しました。作図ツールは領域内をスクロールし、図面と保存・3D表示操作を画面内に保ちます。

## 部屋の取り逃がしへの変更

従来の壁接続方式は前方1.2mまでの欠けしか補わず、広い引き戸相当の開口で閉領域を作れませんでした。同一直線で向き合う壁端に限り2.4mまで補完し、垂直な壁やその延長との仮交点は従来の1.2mを維持します。平行な別壁へは接続しません。候補のための計算だけで、実際の壁・開口・床・家具の衝突判定は変更しません。

壁心がわずかにずれた向き合う端点は、平行方向の差が約3度以内で、横ずれが両方の壁厚の小さい方の半分以内（上限0.15m）なら候補用の接続を作ります。壁の実寸座標は動かしません。薄い壁の厚さ倍率も使い、離れた平行壁を同じ壁として結びません。候補は既存の自己交差・床内・最小面積等の検証を通し、最大100件です。候補や未確定の点は図面・個人配置の保存へ混ぜません。

背景画像は表示と部屋名OCRにだけ利用します。取り込み時の帖数補正に使う画像の部屋候補は従来どおりですが、図面モードの部屋登録へは渡しません。背景が残ったまま壁を全て消すと登録候補もなくなることを両画面幅で検証します。画像から変換した壁を修正した場合も、その時点の図面の形状を使って再検出します。

### 同じ6画像の部分比較

基準はmainの`81ca161`。既存の`drawing-room-candidate-assets/contours.json`の実OpenCV由来の壁を固定して比較しています。以前の出力は上書きせず、[比較JSON](room-registration-assets/comparison.json)へ変更前・変更後の輪郭を記録しています。各画像の室内3点を全て含み、隣室1点を含まない候補の有無で部分評価しています。**全図の正解注釈・部屋数・OCR精度ではありません。** 複数候補が条件を満たすこともあります。

| 画像 | 変更前に参照に合う輪郭 | 変更後 | 比較画像（前 / 変更後） |
| --- | --- | --- | --- |
| monochrome | なし | なし | [前](room-registration-assets/monochrome-before.svg) / [変更後](room-registration-assets/monochrome-wall.svg) |
| colored | なし | あり | [前](room-registration-assets/colored-before.svg) / [変更後](room-registration-assets/colored-wall.svg) |
| dark-background | なし | あり | [前](room-registration-assets/dark-background-before.svg) / [変更後](room-registration-assets/dark-background-wall.svg) |
| textured | なし | なし | [前](room-registration-assets/textured-before.svg) / [変更後](room-registration-assets/textured-wall.svg) |
| cottage | なし | なし | [前](room-registration-assets/cottage-before.svg) / [変更後](room-registration-assets/cottage-wall.svg) |
| riverside | なし | なし | [前](room-registration-assets/riverside-before.svg) / [変更後](room-registration-assets/riverside-wall.svg) |

SVGの緑点が室内、赤点が隣室の参照です。coloredの洋室とdark-backgroundの寝室では、広い開口の補完により対象を分離できました。monochrome・textured・riversideは壁の欠落や接続に制約が残り、cottageは壁のみで候補を作れません。細片や隣接領域の結合も残るため、候補を正解として自動登録しません。図面上で壁を修正するか、同じ登録欄で手動の輪郭指定を使えます。

利用者のimage.pngは図面画面のスクリーンショットで、元の実寸JSONや取り込み原画像ではありません。開口で壁が途切れる状態の確認に使い、同一直線上の広い開口・隣接室・補完上限・別方向の壁を合成テストで検証しています。このスクリーンショット自体を再び原図として壁抽出した結果を、元の図面の改善実測とは扱っていません。

再現は`node frontend/scripts/room-registration/compare.mjs`。手動比較専用で、製品テスト・CIの成功件数へ加算しません。元画像の出典は既存fixtureと`holdout/sources.json`を引き継ぎます。

## OCRの採用方式・配布・ライセンス

PaddleOCR v5 mobileの専用Workerを使い、画像ごとの先読み結果を再利用します。SDK・モデル・ORT WASMは固定版を同じ配信元へ配布し、画像を外部へ送信しません。モデルはリポジトリ内で管理してSHA-256を検証し、ビルド時の外部取得をなくしています。ライセンス、時間切れと中止は[先読みの実装](room-name-prefetch.md)にまとめています。

Tesseractとの比較やPaddleOCR v6、前処理・配布量・UXの測定は[追加調査](room-name-ocr-ux-research.md)を参照してください。[Node上の旧Tesseract比較](room-registration-assets/ocr-node-trials.json)は当時の記録として維持し、現在の採用方式とは区別します。

## 検証

`room-name-candidates.test.js`で部屋名語彙・不正な文字情報・回転位置・隣室との照合・切り出し範囲を検証します。`paddle-ocr-engine.test.js`と`paddle-worker-client.test.js`は初期化中と開始前の取消・古いジョブ・タイムアウト・Worker失敗の後始末、`drawing-room-candidates.test.js`は広い開口と上限・垂直/平行壁、登録済み範囲との重なり・隣室との接触を含む面抽出を確認します。`drawing-room-registration.spec.js`で図上選択、共通Undo/Redo、連続登録と削除後の候補復元を両画面幅で確認します。

`room-name-ocr.spec.js`は実際の日本語OCR、回転文字、隣室の名前の除外、修正・拒否・入力済み名の保護、取消・画像差替え・ツール変更後の遅延結果、図面保存に一時結果を混ぜないことと外部送信がないことを検証します。`room-name-evaluation.spec.js`は日本語の既存4図面について全図での取り逃がし・誤候補・時間をレポートへ添付します。`room-name-crop.spec.js`は既存の白黒図面のトイレと着色図面の浴室・収納を目視指定し、実OCRの候補と元画像への位置照合を検証します。候補の数だけをOCRの精度としません。

既存6画像の実OpenCV、部屋候補・実寸補正・注釈・保存のUIは`drawing-room-candidates.spec.js`、`floor-plan-rooms.spec.js`、`drawing-annotations.spec.js`でデスクトップ・モバイル幅から確認します。実WebGLの図面・部屋名・家具は通常の全件E2Eで引き続き検証します。実機タッチやGitHub Actions上の成功とは区別します。

先読みへの変更前はユニット34ファイル、本番ビルド、通常の全件E2E379件、`npm run test:floor-plan --prefix frontend`の既存4画像の壁・非壁領域の部分評価が成功しました。壁の部分評価を部屋候補やOCRの精度と混同しません。全件E2Eは実WebGLを含み、スキップ・flakyはありません。GitHub Actionsと実機タッチは未確認です。

[デスクトップの登録画面](room-registration-assets/registration-desktop.png) / [モバイル幅の登録画面](room-registration-assets/registration-mobile.png)

先読みへの変更後はユニット37ファイル、本番ビルド、通常コマンドのE2E385件（UI344件・実WebGL41件）が通過しました。E2Eの結果JSONはexitCode 0ですが、外側の実行セッションは143を返したため、終了処理の確認と合わせて[計測記録](e2e-performance.md)に残しています。準備済みの候補表示はデスクトップ12.3ms・モバイル幅10.6msで、再選択と保存後に認識を追加しないことを検証しました。初回の全図認識と取り逃がしは[製品構成での部分評価](room-name-prefetch.md#製品構成での実画像の部分評価)を参照してください。

先読みへの変更後も`npm run test:floor-plan --prefix frontend`の既存4画像の壁・非壁領域の部分評価は成功しました。これは従来の線抽出との比較であり、今回のOCR変更による壁精度の改善を示す結果ではありません。

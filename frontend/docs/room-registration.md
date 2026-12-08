# 部屋の登録・室名候補（#130 / #138）

選択後の待ちを減らす次の構成は[UXの追加調査](room-name-ocr-ux-research.md)に記録しています。以下は現在の製品の動作です。

## 操作

図面の「部屋を登録」を開くと、現在の図面の壁だけから部屋候補を検出します。背景画像の有無や画像解析の閉領域は、登録用の部屋候補へ使いません。「部屋候補」の選択欄は図上の番号に対応します。図上の候補をクリック・タップ、またはEnter/Spaceでも選べます。選択・点の追加・移動は上部の「元に戻す」「やり直す」で取り消せます。登録前の輪郭は図面の保存へ含めません。合わない場合は白い点をドラッグ・矢印キーで修正するか、「輪郭を描き直す」で図上に3〜64点を指定します。L字・斜めの輪郭もそのまま扱います。「候補を再検出」は入力中の室名と手動の輪郭を保持します。

室名を入力し、「この部屋を登録」で既存の注釈として確定します。登録後も同じ欄を開いたまま、室名と選択輪郭をリセットして次の部屋を登録できます。登録済みの部屋と面積が重なる候補は除外し、辺だけを共有する隣室は残します。登録・削除・Undo/Redoに追随して候補を更新します。登録済みの部屋は従来どおり名前・頂点の編集、Undo/Redo、削除、図面保存・JSON往復、3D表示へ反映できます。室名を入れずに作図へ戻る場合は「登録をやめる」を使います。空白の名前を保存するように注釈モデルを変更してはいません。

下絵がある場合は部屋を選ぶと文字認識が始まり、輪郭内の室名を候補ボタンで表示します。候補を押すと室名欄へ入力します。認識結果だけでは入力欄を変更せず、入力中の名前も維持します。候補を選ぶ操作では入力済みの文字列も置き換えられます。元画像を保存しないため、図面を再読み込みした後にはOCRを実行できません。

UIは関連する操作だけを「部屋を登録」の中へ開く段階的な表示とし、輪郭・室名を`fieldset/legend`でまとめています。数十個の候補ボタンを常設せず、ネイティブの選択欄、明示したラベル、キーボード操作、`role=status`による処理状態の通知を使います。[W3Cのフォームラベル](https://www.w3.org/WAI/tutorials/forms/labels/)と[APGのDisclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)を参照しました。作図ツールは領域内をスクロールし、図面と保存・3D表示操作を画面内に保ちます。

## 部屋の取り逃がしへの変更

従来の壁接続方式は前方1.2mまでの欠けしか補わず、広い引き戸相当の開口で閉領域を作れませんでした。同一直線で向き合う壁端に限り2.4mまで補完し、垂直な壁やその延長との仮交点は従来の1.2mを維持します。平行な別壁へは接続しません。候補のための計算だけで、実際の壁・開口・床・家具の衝突判定は変更しません。

壁心がわずかにずれた向き合う端点は、平行方向の差が約3度以内で、横ずれが両方の壁厚の小さい方の半分以内（上限0.15m）なら候補用の接続を作ります。壁の実寸座標は動かしません。薄い壁の厚さ倍率も使い、離れた平行壁を同じ壁として結びません。候補は既存の自己交差・床内・最小面積等の検証を通し、最大100件です。候補や未確定の点は図面・個人配置の保存へ混ぜません。

背景画像は表示と室名OCRにだけ利用します。取り込み時の帖数補正に使う画像の部屋候補は従来どおりですが、図面モードの部屋登録へは渡しません。背景が残ったまま壁を全て消すと登録候補もなくなることを両画面幅で検証します。画像から変換した壁を修正した場合も、その時点の図面の形状を使って再検出します。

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

PaddleOCR・Guten OCR・Namida OCR・Scribe.jsの既存例と、公式PaddleOCR SDKの6画像での実測は[ライブラリ比較](room-name-ocr-alternatives.md)を参照してください。

- Tesseract.js **6.0.1**、ロックファイルで固定したtesseract.js-core **6.1.2**、`@tesseract.js-data/jpn` **1.0.0**の`4.0.0_best_int/jpn.traineddata.gz`を同梱します。公式の[ローカル配布](https://github.com/naptha/tesseract.js/blob/v6.0.1/docs/local-installation.md)を参考に、CDNの既定値へフォールバックしないURLを渡します。Workerと辞書は操作時だけ読み込みます。
- 同梱アセットの生サイズはWorker約111KB、LSTM専用のWASM内包JS約3.95MB、日本語モデル約2.03MB、接続用遅延JS約3KBです。gzipによるHTTP配信の設定はこの値とは別です。SIMD専用ビルドを必須にせずLSTM用の汎用コアを使います。
- エンジンと日本語traineddataの上流はApache-2.0、npmの言語パッケージメタデータはMIT表記です。[naptha/tessdataのライセンス](https://github.com/naptha/tessdata/blob/gh-pages/LICENSE)と同梱した`public/licenses/tesseract-Apache-2.0.txt`を参照してください。
- 画像・文字・進捗をサーバーや外部OCRサービスへ送信しません。辞書・エンジンも同じ配信元から取得し、OCRのIndexedDBキャッシュを使いません。新しいAPI、認証、画像保持のバックエンド要件はありません。

解析済みの長辺1024px以下の画像から、指定中の部屋の外接範囲を切り出します。範囲が未指定・不正・小さすぎる場合は全図を使います。白背景へ2倍に拡大し、0/270/90/180度の順に疎な文字列を認識し、輪郭内に信頼度60以上の室名があれば回転を打ち切ります。切り出した部屋で候補がない場合だけ、外枠に接続する濃い罫線を除いた2倍・4倍画像でブロック認識を再試行します。外枠につながる黒画素が20%を超える画像では罫線除去を行いません。元画像と壁抽出には影響しません。同じ画像・切り出し範囲の結果は最大32件キャッシュし、再選択ではWorkerを起動しません。手動の輪郭編集は400msまとめて開始します。拡大後の長辺は2048px以内です。認識位置は切り出し前の原画像の正規化座標へ戻してから輪郭と照合します。線や模様を消すために既存の壁用マスクへ置き換えることはしません。室名語彙（洋室・和室・LDK・浴室など）だけを候補にし、帖数・寸法を名前へ混ぜません。全角英字・空白を正規化し、信頼度30未満・不正bboxを除外します。複数の室名を一行へ誤結合した結果は共通の中央位置で割り当てず、候補から除きます。位置・信頼度・未採用文字は一時状態で、確認した名前だけが既存の部屋注釈へ入ります。

初期化中も中止できるよう、固定版のWorkerプロトコルのload / loadLanguage / initialize / setParameters / recognizeを専用関数に隔離しています。ライブラリ更新時は実ブラウザのOCRテストが必要です。取消・再実行・ツール切替・画像/図面差替え・アンマウント・90秒のタイムアウトでWorkerを終了し、ジョブIDとAbortSignalで遅延結果を拒否します。Bitmapは終了時に閉じます。失敗時は手入力で続けられ、壁解析・一辺や帖数の実寸補正とは独立しています。

[Node上の手動実験](room-registration-assets/ocr-node-trials.json)では、一律4倍への拡大でモノクロ図面のLDK等が読めなくなる例があったため、2倍を先行します。着色図面の浴室は全図や切り出しの疎な文字分割で拾えず、部屋を切り出したブロック分割では候補になりました。約16MBの通常辞書も比較しましたが、細かい日本語の改善が限定的で配布サイズが増えるため約2MBのLSTM用辞書を採用しています。これらはPillow 13.0.0で拡大したNode版の比較であり、ブラウザの補間やコアの条件とは異なります。採用した経路は別途ブラウザで確認します。

小さい文字・低解像度・罫線との接触・木目・斜め撮影・語彙外の名称は取り逃がします。90度単位の回転は処理しますが、任意角度や縦書き専用モデルには対応していません。4方向の結果には誤候補も混ざるため、候補の採否と修正を利用者に委ねます。

## 検証

`room-name-candidates.test.js`で室名語彙・不正な文字情報・回転位置・隣室との照合・切り出し範囲を検証します。`room-name-ocr.test.js`は初期化中と開始前の取消・古いジョブ・進捗・タイムアウト・Worker失敗の後始末、`drawing-room-candidates.test.js`は広い開口と上限・垂直/平行壁、登録済み範囲との重なり・隣室との接触を含む面抽出を確認します。`drawing-room-registration.spec.js`で図上選択、共通Undo/Redo、連続登録と削除後の候補復元を両画面幅で確認します。

`room-name-ocr.spec.js`は実際の日本語OCR、回転文字、隣室の名前の除外、修正・拒否・入力済み名の保護、取消・画像差替え・ツール変更後の遅延結果、図面保存に一時結果を混ぜないことと外部送信がないことを検証します。`room-name-evaluation.spec.js`は日本語の既存4図面について全図での取り逃がし・誤候補・時間をレポートへ添付します。`room-name-crop.spec.js`は既存の白黒図面のトイレと着色図面の浴室を目視指定し、実OCRの候補と元画像への位置照合を検証します。候補の数だけをOCRの精度としません。

既存6画像の実OpenCV、部屋候補・実寸補正・注釈・保存のUIは`drawing-room-candidates.spec.js`、`floor-plan-rooms.spec.js`、`drawing-annotations.spec.js`でデスクトップ・モバイル幅から確認します。実WebGLの図面・室名・家具は通常の全件E2Eで引き続き検証します。実機タッチやGitHub Actions上の成功とは区別します。

ローカル検証はユニット34ファイル、本番ビルド、通常の全件E2E379件、`npm run test:floor-plan --prefix frontend`の既存4画像の壁・非壁領域の部分評価が成功しました。壁の部分評価を部屋候補やOCRの精度と混同しません。全件E2Eは実WebGLを含み、スキップ・flakyはありません。GitHub Actionsと実機タッチは未確認です。

[デスクトップの登録画面](room-registration-assets/registration-desktop.png) / [モバイル幅の登録画面](room-registration-assets/registration-mobile.png)

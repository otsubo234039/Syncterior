# 部屋名OCRの既存実装・ライブラリ比較（#130）

選択後の待ち時間を考慮した追加比較と、全図の先読み・Worker再利用・v6比較の結論は[UXの追加調査](room-name-ocr-ux-research.md)を参照してください。以下は最初の方式選定時の調査です。

2026-12-07に公式資料・実装例と、既存図面のブラウザ内認識を調査しました。画像は外部OCRへ送信せず、実験時にモデルだけ配布元から取得しました。

| 候補 | ブラウザ・日本語の実装 | ライセンス・配布上の確認 | 今回の判断 |
| --- | --- | --- | --- |
| [Tesseract.js](https://github.com/naptha/tesseract.js) | Worker/WASM、日本語traineddata、文字位置・信頼度を取得 | Apache-2.0。今回の同梱データ・コア等は約6.1MB | 部屋単位の認識に採用。全図、小字、罫線接触には取り逃がしが多い |
| [公式PaddleOCR.js SDK](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js) | ONNX Runtime WebとOpenCV。文字検出→切り出し→認識、WASM/WebGPU、Worker。PP-OCRv5 mobileの日本語を実測 | Apache-2.0。モデル・ORT WASMもローカル配布が必要。SDK単体のnpm unpackedSizeは23,798,562 bytesで、モデル・依存WASMは別 | 全図の日本語認識改善の有力候補。今回の登録用の切り出しでは取り逃がしもあり、製品のエンジンは置換しない |
| [Guten OCR](https://github.com/gutenye/ocr) | PaddleOCRとONNX RuntimeのJS/TS実装。ブラウザ対応、独自モデルと辞書を指定できる | MIT。日本語用のモデル・文字辞書と配布経路の組合せ確認が必要 | 公式SDKと同じ系統。今回の実測は公式SDKへ集中 |
| [Namida OCR](https://github.com/Leapward-Koex/Namida-OCR) | 日本語向けブラウザ拡張。Tesseractと実験的PaddleOCRの使い分けを参照できる | GPL-3.0。実装の参照にとどめ、コードは取り込んでいない | 日本語OCRの画面・局所画像・推論エンジンを分離する事例 |
| [Scribe.js](https://github.com/scribeocr/scribe.js/blob/master/docs/scribe_vs_tesseract.md) | Tesseractの複数認識系を組み合わせる文書OCR | AGPL-3.0または商用ライセンス。文書全体の処理を主眼とする | 小さい部屋名の局所認識への改善を未実証。今回は採用しない |

PaddleOCRの日本語モデルをONNXへ変換してブラウザ利用する公開例には[ppocrv5-mobile-web-onnx](https://huggingface.co/nakamura196/ppocrv5-mobile-web-onnx/blob/main/README.md)と、そこで紹介されている[IIIF Kasane](https://kasane.ldas.jp/)もあります。モデルだけを持ち込む方式でも、文字検出・回転・座標復元・キャンセルはアプリ側で必要です。図面の壁候補を文字認識マスクに置き換えることとは別の処理です。

## ブラウザでの手動比較

`@paddleocr/paddleocr-js@0.4.2`をリポジトリ外へ一時導入し、PP-OCRv5 mobileのdet/rec、ONNX Runtime Web 1.24.3のWASM・1 threadで実行しました。CodespacesのPlaywright Chromiumで元画像をCanvasで2倍へ拡大して入力し、`lang: 'japan', ocrVersion: 'PP-OCRv5'`、他の認識パラメータは既定値です。モデル初期化後に同じインスタンスで順次推論しています。WebGPUは利用できませんでした。

初回に試したWorkerモードはViteの依存事前最適化後のWorkerアセットが404になったため、エンジンの認識比較は`worker: false`で実行しました。専用Workerへの組込み・中止・モバイルでのメモリ・本番同梱は未検証です。これはSDKがWorker非対応という意味ではありません。公式のWorker配布設定に沿った別のバンドル検証が必要です。

| 入力 | 初期化後の推論時間 | 目視した結果の例 |
| --- | ---: | --- |
| monochromeのトイレ範囲、原画素[90,95,181,179] | 0.29秒 | 検出なし（今回のTesseract切り出し経路では読める） |
| coloredの浴室範囲、[337,29,414,120] | 0.46秒 | 浴室、信頼度約0.996 |
| monochrome全図 | 3.30秒 | トイレ・洋室・LDK・バルコニー。脱衣所は「股衣所」 |
| colored全図 | 3.72秒 | 洋・浴室・収納・LDK・玄関。「クロー」「ゼット」に分離、WCは「WO」 |
| dark-background全図 | 1.61秒 | BR・LDKなど |
| textured全図 | 2.22秒 | 洗面室・子供室・LDK。玄関は「玄圆」、浴室は「U8」 |
| cottage全図 | 3.80秒 | 認識文字なし |
| riverside全図 | 17.28秒 | 英語のBEDROOM・PARLOR等。多数の誤字・寸法も混在 |

モデル初期化は別実行で約6.64秒、続く実行で約4.57秒でした。ネットワーク・HTTPキャッシュを統制した冷起動比較ではありません。推論時間へモデル取得と初期化を含めていません。全図の壁候補抽出や3D処理とも別です。[生の結果](room-registration-assets/ocr-paddle-browser-trials.json)に文字列・位置・信頼度・実行時間を残します。出典は既存fixtureのものを引き継ぎます。全6画像はサイズ・言語・文字数が異なり、件数や時間だけを精度・製品速度の保証には使いません。

Tesseractの全図評価ではmonochrome/texturedの日本語を多く取り逃がしており、PaddleOCRには改善の余地があります。一方、現在の「選んだ部屋を読む」入力でPaddleOCRが常に勝るとは確認できません。今回は配布サイズの小さいTesseractの局所認識を維持し、回転の早期終了・最大32範囲の結果再利用・手動編集の開始集約を採用します。認識結果は候補として提示し、入力は利用者が押した時だけ変更します。

将来PaddleOCRへ置換する場合は、(1)同じ室内範囲を複数ずらして検出欠落を評価、(2)全図結果と局所結果の照合、(3)モデル・WASMの同一配信元固定とライセンス同梱、(4)専用Workerの初期化中取消、(5)狭い画面・実機メモリ・再選択時の時間、を満たした上で判断します。この調査を製品E2EやCIの成功件数には加算しません。

再現する場合は、他のE2E・比較が終わった状態で次を実行します。SDKは製品の依存へ入りません。ローカル4199番を使い、他の比較と同じ実行ロックを取得します。モデル配布元へのネットワーク接続が必要です。既存の実測JSONを更新する手動実験です。

```bash
npm install --prefix /tmp/syncterior-ocr-alternatives --no-save @paddleocr/paddleocr-js@0.4.2
node frontend/scripts/room-registration/ocr-alternatives.mjs --packages=/tmp/syncterior-ocr-alternatives
```

## 部屋の輪郭候補を作る既存方式

部屋名OCRに加えて、現在の図面の壁から部屋を作る部分も調べました。部屋登録では背景画像を根拠にしないという要件のため、画像からの学習モデルを登録候補へ追加する方式は採用しません。

| 候補・実例 | 対象と前提 | 今回の判断 |
| --- | --- | --- |
| [Turf polygonize](https://turfjs.org/docs/api/polygonize) | 平面グラフの線から面を作る。入力線は交点で分割し、端点で接続している必要がある。行き止まり・面を囲まない橋の処理がある。[MIT](https://github.com/Turfjs/turf/blob/master/LICENSE) | 面の追跡処理の置換候補。ただし扉の隙間、欠け、壁心のずれを自動推定する機能ではない |
| [JSTS](https://github.com/bjornharrtell/jsts) / [JTS Polygonizer](https://locationtech.github.io/jts/javadoc/org/locationtech/jts/operation/polygonize/Polygonizer.html) | 線の交点分割・位相演算・面生成を組み合わせられる。Polygonizer単体は交点で分割された線を前提とし、接続不足・切断辺・不正輪郭を報告する。JSTSは[EDL/EPLのライセンス文書](https://github.com/bjornharrtell/jsts/blob/master/license.txt)を提供 | 大規模・複雑な線分集合の処理を共通化する候補。開口の補完条件や登録済み領域の除外はアプリ側で必要 |
| [CubiCasa5K](https://github.com/CubiCasa/CubiCasa5k)の部屋・境界認識 | 図面画像を入力する学習モデルとデータセット。[公開ライセンス](https://github.com/CubiCasa/CubiCasa5k/blob/master/LICENSE)はCC BY-NC 4.0 | 現在の図面の壁だけを参照する登録処理とは入力が異なる。モデル・データの利用条件と日本語図面での品質評価も別に必要で、今回は導入しない |

既存の壁候補に面ができない主因は、広い開口で壁が切れていることや端点のわずかなずれです。汎用のpolygonizeをそのまま入れても、この接続不足は残ります。そのため今回は現在の面追跡を維持し、根拠のある壁端の補完を改善しました。候補の追跡部分をライブラリへ置き換えただけで精度が上がったとは扱っていません。Turf/JSTS/CubiCasa5Kは資料・実装の調査であり、このリポジトリの実図面で実測比較したという意味ではありません。既存6画像と合成形状で実測したのは、[今回の壁端補完と従来実装の比較](room-registration.md#同じ6画像の部分比較)です。

# 壁からの部屋候補と3D部屋名（Issue #133）

#130・#138で候補選択と手動指定を「部屋を登録」に統合し、広い同一直線の開口の補完、現在の図面の壁に限定した検出、部屋名OCRを追加しました。現在の操作・比較・制約は[部屋の登録](room-registration.md)を参照してください。以下は#133時点の記録です。

## 操作とモデル

図面の「壁から部屋候補を検出」で現在の壁心から候補を作ります。図面の番号付き輪郭と候補ボタンを照合し、「部屋候補Nを使う」で既存の範囲指定へ取り込みます。白い点をドラッグ・矢印キーで修正し、部屋名を入力して「部屋を記録」で確定します。手動指定も引き続き利用できます。候補がない場合は手動指定を案内します。

検出・候補選択・取消は壁、床、開口、家具、保存、履歴を変更しません。記録だけが既存の注釈検証とUndo/Redoへ進みます。再検出しても編集中の手動輪郭を消しません。候補を選び直すと未確定の輪郭を置き換え、入力済みの部屋名は維持します。範囲指定の取消・Esc・ツール切替で候補を閉じられます。

壁・床・寸法が変わると候補を破棄します。Workerは再実行、取消、形状変更、図面の差し替え、アンマウント、10秒のタイムアウトで終了します。実行ごとのジョブ同一性を確認し、終了済みWorkerからの結果を適用しません。Worker失敗時も手動指定を続けられます。

保存済みの部屋注釈を3Dへ反映すると、範囲内の代表点に部屋名を表示します。凹形は当初走査線による内点を使い、#169で輪郭内の余白が大きい点を探索する方式へ変更しました。現在の方式と制約は[手動指定の対応方針](manual-room-outline-policy.md)を参照してください。ラベルはDreiのHtmlで画面に正対し、家具選択やドラッグを妨げないようpointerEventsを無効にします。壁や家具の背後でも部屋名を読める表示です。長い名前は省略し、編集欄で全文を確認できます。

配置中の家具一覧と選択家具の編集欄には、回転したXZ外形全体が収まる登録範囲の名前を表示します。凹部をまたぐ外形は対象外、辺の接触は許可します。複数の部屋範囲に収まる場合は全て表示し、同名はまとめます。家具が範囲をまたぐ場合や範囲外の場合は表示しません。所属IDや表示名を家具データへ複製せず、位置・寸法・回転・注釈から導出するため、移動や部屋名変更に追随します。保存形式・共有APIの拡張はありません。

## 調査と方式選定

- [JTS Polygonizer](https://locationtech.github.io/jts/javadoc-1.18.0/org/locationtech/jts/operation/polygonize/Polygonizer.html)と[Shapely polygonize](https://shapely.readthedocs.io/en/stable/reference/shapely.polygonize.html)を参考に、交点で分割した平面グラフの有界面を求める方式を採用しました。これらのライブラリは依存へ追加せず、限定した壁線分の計算を純粋関数に分離しています。
- 既存のOpenCV画像マスク方式は、壁の太さを扱いやすく、元画像の閉領域も利用できます。一方、図面編集後の壁から使うには再ラスター化・解像度・壁幅に依存した輪郭近似とOpenCVの読み込みが必要です。壁心の接続方式は実寸座標を保ち、手描き・修正した壁や斜め壁にも同じ処理を使えます。画像の壁認識そのものの誤りを解消する方式ではありません。
- [Reactの状態設計](https://react.dev/learn/choosing-the-state-structure)の指針に沿い、候補は確定モデルから独立した一時状態、家具の所属名は導出値として扱います。
- [Drei Html](https://drei.docs.pmnd.rs/misc/html)の位置追随とポインターイベント制御を利用し、文字用の新たなフォント配信や3D当たり判定を追加しません。

## 推定の規則と制約

壁の開口は推定時だけ元の壁心で閉じます。孤立した壁端は、その壁の前方1.2m以内で最初に届く別の壁まで仮延長します。実際の壁や開口は変更しません。交点・T字・同一直線上の重複を分割して有向辺を角度順にたどり、外側の面を除外します。短い行き止まりと同一直線上の中間点は輪郭から除きます。

候補は0.25m²以上、3〜64頂点、床1枚の内側、最大100件です。既存の範囲内・自己交差・最小辺長の検証も使います。穴のある注釈は現行モデルで表現できないため、別の閉領域を内包する外側候補は除外します。角で両方の壁端が離れている場合は、相手側の必要な延長も1.2m以内であれば仮交点まで延長します。1.2mを超える欠けや前方に仮交点を作れない欠けは自動補完できません。廊下・屋外・家具由来の誤った壁線も閉領域を作り得ます。候補は室内の正解ではなく、手動修正の出発点です。図面の単位合わせが不正確な場合は補完距離も適切でなくなります。

## 検証方法

`drawing-room-candidates.test.js`で閉領域、隣接室、L字、斜め壁、開口と欠け、交差・重複・行き止まり、候補なし、不正壁、床外、穴、家具の回転外形と凹部を確認します。

通常の`npm run test:e2e --prefix frontend -- drawing-room-candidates.spec.js drawing-annotations.3d.spec.js --no-deps`で対象シナリオを実行できます。デスクトップ・モバイル幅で候補選択、点修正、記録、取消、Undo、手動指定維持、編集・取消・再実行・図面差し替え後の古いWorker結果拒否を確認します。実WebGLでは部屋名表示、家具所属名の表示・移動後の消失、図面と家具保存の独立性を確認します。

既存4画像とholdout 2画像は実OpenCV Workerで変換し、変換前の画像マスク候補と変換後の壁接続候補の輪郭JSON・画像をPlaywrightレポートへ添付します。両方式は入力が異なり、候補数の多さは精度を表しません。比較は輪郭、隣室との分離、取り逃がし・誤候補を見るためのもので、図面全体の正解との一致率ではありません。

## 実測結果（2026-12-04、ローカル）

対象E2Eは20件成功しました（desktop 9件、mobile 9件、実WebGL 2件）。通常のユニットテストは29ファイル成功、新規ロジックは10ケースを個別にも確認しました。本番ビルドと`git diff --check`も成功しています。GitHub Actions上の実行と実機タッチ操作は未確認です。

[デスクトップの部屋名・家具所属名](drawing-room-candidate-assets/room-labels-desktop.png) / [モバイル幅の部屋名・家具所属名](drawing-room-candidate-assets/room-labels-mobile.png)

画像6枚の比較結果は以下です。件数は出力の記録であり、精度ではありません。図面全体の正解注釈はありません。

| 画像 | 元画像のマスク候補 | 同じ壁データのマスク候補 | 採用した壁接続候補 | 輪郭を見て確認した制約 |
| --- | ---: | ---: | ---: | --- |
| monochrome | 37 | 19 | 7 | 水回り・収納に加えて広い領域が出るが、複数空間の結合を手直しする必要がある |
| colored | 36 | 19 | 9 | 浴室・収納などは出るが、洋室・LDKを取り逃がし、バルコニーの細片も候補になる |
| dark-background | 56 | 18 | 12 | 水回り・玄関付近に候補が集中し、LDK・寝室の取り逃がしと細片候補が残る |
| textured | 43 | 27 | 10 | 浴室・脱衣室・収納などが出るが、LDK・寝室・子供室の閉領域が不足する |
| cottage | 14 | 9 | 0 | 抽出後の壁の接続だけでは候補を作れない。元画像マスクと壁マスクの方がこの例に適する |
| riverside | 49 | 0 | 11 | マスク方式が同じ壁では候補なしになる一方、壁接続は一部の室を提示する。ただし寝室の一部分だけを囲む候補と隣室への結合が残る |

元画像マスクと変換後の壁では入力が異なります。比較を補うため、**同じ変換済みの壁**を最大768px・外周8pxの余白でマスクへ描き、既存の`findRoomCandidates`を再利用した比較も行いました。これはNode上のOpenCVによる手動比較であり、製品Workerの新しい経路を追加したものではありません。Matは各ケースのfinallyで解放します。元画像のマスクと製品の壁接続候補は別途、両画面幅の実ブラウザWorkerで検証しています。

| 合成図面 | 同じ壁のマスク候補 | 壁接続候補 | 比較結果 |
| --- | ---: | ---: | --- |
| 閉じた一室 | 1 | 1 | 壁接続は壁心面積35m²を維持。マスクは内側へ寄った33.36m² |
| 扉開口のある隣接二室 | 3 | 2 | 両方式で分離。マスクには類似候補が残り、壁接続は各17.5m² |
| 1mの壁の欠け | 1 | 1 | 推定内だけで閉じる。壁接続は元の壁心面積を維持 |
| L字 | 1 | 1 | 凹部を残す。壁接続13.5m²、マスク12.18m² |
| 斜め壁 | 4 | 1 | マスクの近似違い4候補に対し、壁接続は壁心面積20m²の一輪郭 |
| 壁なし | 0 | 0 | 自動確定せず手動指定を利用 |

壁接続方式は実寸と手編集した壁をそのまま使い、合成図面での面積・隣室分離が明確で、OpenCVの再読み込みを避けられるため採用しました。ただし、上記の通りマスク方式より一般に認識精度が高いという結論ではありません。壁の欠落を大きなclosingで補う方式は、隣室の結合や候補の重複も増えるため製品の自動適用には使いません。画像で大きな部屋が出ないケースでは、手動輪郭を使う必要があります。

### 画像・輪郭と再現方法

| 画像 | 元画像マスク（ブラウザ） | 壁接続（ブラウザ、下絵付き） | 同じ壁マスク（手動比較） | 同じ壁接続（手動比較） |
| --- | --- | --- | --- | --- |
| monochrome | [画像](drawing-room-candidate-assets/monochrome-mask.png) | [画像](drawing-room-candidate-assets/monochrome-graph.png) | [輪郭](drawing-room-candidate-assets/monochrome-wall-mask.svg) | [輪郭](drawing-room-candidate-assets/monochrome-wall-graph.svg) |
| colored | [画像](drawing-room-candidate-assets/colored-mask.png) | [画像](drawing-room-candidate-assets/colored-graph.png) | [輪郭](drawing-room-candidate-assets/colored-wall-mask.svg) | [輪郭](drawing-room-candidate-assets/colored-wall-graph.svg) |
| dark-background | [画像](drawing-room-candidate-assets/dark-background-mask.png) | [画像](drawing-room-candidate-assets/dark-background-graph.png) | [輪郭](drawing-room-candidate-assets/dark-background-wall-mask.svg) | [輪郭](drawing-room-candidate-assets/dark-background-wall-graph.svg) |
| textured | [画像](drawing-room-candidate-assets/textured-mask.png) | [画像](drawing-room-candidate-assets/textured-graph.png) | [輪郭](drawing-room-candidate-assets/textured-wall-mask.svg) | [輪郭](drawing-room-candidate-assets/textured-wall-graph.svg) |
| cottage | [画像](drawing-room-candidate-assets/cottage-mask.png) | [画像](drawing-room-candidate-assets/cottage-graph.png) | [輪郭](drawing-room-candidate-assets/cottage-wall-mask.svg) | [輪郭](drawing-room-candidate-assets/cottage-wall-graph.svg) |
| riverside | [画像](drawing-room-candidate-assets/riverside-mask.png) | [画像](drawing-room-candidate-assets/riverside-graph.png) | [輪郭](drawing-room-candidate-assets/riverside-wall-mask.svg) | [輪郭](drawing-room-candidate-assets/riverside-wall-graph.svg) |

ブラウザの再現は上記の対象E2Eコマンドで行えます。Playwrightの「輪郭比較」添付に入力図面と両方式の輪郭が入ります。今回の入力と出力は[contours.json](drawing-room-candidate-assets/contours.json)、同じ壁の方式比較は[wall-method-comparison.json](drawing-room-candidate-assets/wall-method-comparison.json)です。手動比較だけの再現は`node frontend/scripts/drawing-rooms/compare.mjs`で行います。合成図面の輪郭SVGも同じディレクトリへ出力します。通常CIの成功件数へ手動比較を加算しません。画像の出典と利用条件は既存の`e2e/fixtures/floor-plans/`と`holdout/sources.json`を引き継ぎます。

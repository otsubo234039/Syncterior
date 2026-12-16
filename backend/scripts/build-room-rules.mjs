// src/room-rules.mjs を作り直す(または、作り直しが必要かを確かめる)スクリプト。
//
// room-rules.mjs は、フロントの「操作の決まり」(utils/room-state.js・floor-plan.js・
// imported-furniture.js と data/plans.js)を
// esbuild で 1 ファイルにまとめたコピー。サーバーとフロントで同じ判定(重なり・はみ出し・
// 壁付けなど)を使うためにある。手で直さず、フロントが変わったらこのスクリプトで作り直す。
//
//   npm run build:rules   作り直して src/room-rules.mjs を上書きする
//   npm run check:rules   作り直した結果が今のファイルと同じかだけを確かめる(違えば失敗)
//
// ※ 実行時にフロントのファイルを import するわけではない(Lambda には room-rules.mjs だけを入れる)。
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const backendDir = resolve(here, "..");
const outFile = resolve(backendDir, "src/room-rules.mjs");
const plannerDir = "../frontend/src/features/room-planner";

const HEADER = `// このファイルは自動生成です。手で直さないでください。
// 元: frontend/src/features/room-planner/utils/room-state.js・floor-plan.js・imported-furniture.js と data/plans.js
// 作り直し: backend で npm run build:rules(確認だけなら npm run check:rules)
`;

const result = await build({
  stdin: {
    contents: [
      `export { applyRoomOperation, isRoomLayout, isRoomSnapshot, isRoomMemo, MAX_ROOM_MEMO_LENGTH } from "${plannerDir}/utils/room-state.js";`,
      `export { CUSTOM_PLAN_KEY, isFloorPlan } from "${plannerDir}/utils/floor-plan.js";`,
      `export { hasImportedFurniture } from "${plannerDir}/utils/imported-furniture.js";`,
      `export { plans } from "${plannerDir}/data/plans.js";`,
    ].join("\n"),
    resolveDir: backendDir,
    sourcefile: "room-rules-entry.js",
    loader: "js",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  charset: "utf8",
  write: false,
  logLevel: "warning",
});

const generated = HEADER + result.outputFiles[0].text;

if (process.argv.includes("--check")) {
  const current = (await readFile(outFile, "utf8").catch(() => "")).replace(/\r\n/g, "\n");
  if (current !== generated) {
    console.error(
      "src/room-rules.mjs がフロントの最新と違います。npm run build:rules で作り直し、" +
        "index.mjs の検品(Zod)も合わせて直してから Lambda に上げてください。"
    );
    process.exit(1);
  }
  console.log("src/room-rules.mjs はフロントの最新と同じです。");
} else {
  await writeFile(outFile, generated);
  console.log("src/room-rules.mjs を作り直しました。");
}

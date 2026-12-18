import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// 差分が取得できない場合は品質評価を省略しない。
export function requiresQuality(eventName, paths) {
  if (!['pull_request', 'push'].includes(eventName) || !Array.isArray(paths)
    || paths.some(path => typeof path !== 'string')) return true;
  return paths.some(path => [
    /^\.github\/workflows\/frontend-ci\.yml$/,
    /^frontend\/(package(?:-lock)?\.json|playwright\.config\.js|vite\.config\.js)$/,
    /^frontend\/public\//,
    /^frontend\/src\/features\/room-planner\/utils\/(floor-plan|opencv|drawing-|room-|paddle-)/,
    /^frontend\/src\/features\/room-planner\/hooks\/use-(room-planner|room-name|drawing-room)/,
    /^frontend\/src\/features\/room-planner\/components\/(floor-plan|drawing-|room-registration)/,
    /^frontend\/src\/features\/room-planner\/data\/plans\.js$/,
    /^frontend\/e2e\/(floor-plan|drawing-room-candidates|room-name|fixtures\/)/,
    /^frontend\/scripts\/(e2e-|run-e2e|evaluate-floor-plan|paddle-ocr)/,
  ].some(pattern => pattern.test(path)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME: event, QUALITY_BASE: base, QUALITY_HEAD: head } = process.env;
  const sha = value => /^[a-f0-9]{40,64}$/i.test(value ?? '') && !/^0+$/.test(value);
  let paths;
  if (sha(base) && sha(head)) {
    const diff = spawnSync('git', ['diff', '--name-only', '--diff-filter=ACDMRT', base, head], { encoding: 'utf8' });
    if (diff.status === 0) paths = diff.stdout.split('\n').filter(Boolean);
  }
  const enabled = requiresQuality(event, paths);
  console.log(`品質評価: ${enabled ? '実行' : '対象外'}（${paths ? `変更${paths.length}ファイル` : '差分未取得・定期・手動実行'}）`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `enabled=${enabled}\n`);
}

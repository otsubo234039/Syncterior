import React, { useEffect, useRef, useState } from 'react';
import { generateFurnitureModel } from '../app/tripo-test-api';

export function TripoTestPanel() {
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('待機中');
  const [progress, setProgress] = useState(0);
  const [modelUrl, setModelUrl] = useState('');
  const [error, setError] = useState('');
  const controllerRef = useRef(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  function handleFileChange(event) {
    const nextFile = event.target.files?.[0] ?? null;
    setFile(nextFile);
    setError('');
    setModelUrl('');
    setStatus(nextFile ? '画像を選択しました' : '待機中');
    setProgress(0);
  }

  async function handleGenerate() {
    if (!file || controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setError('');
    setModelUrl('');
    setStatus('開始中...');
    setProgress(0);
    try {
      const result = await generateFurnitureModel(file, (st, prog) => {
        setStatus(st);
        setProgress(prog);
      }, { signal: controller.signal });
      setModelUrl(result.modelUrl);
      setStatus('完了');
    } catch (err) {
      if (err?.name === 'AbortError') {
        setStatus('中止しました');
      } else {
        setError(err instanceof Error ? err.message : 'Tripo APIとの通信に失敗しました。');
        setStatus('エラー');
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }

  function handleCancel() {
    controllerRef.current?.abort();
  }

  return (
    <section className="tripo-test-page" aria-labelledby="tripo-test-title">
      <a href="/planner" className="tripo-test-back">シミュレーターへ戻る</a>
      <h1 id="tripo-test-title">Tripo API 疎通テスト</h1>
      <p>画像を選択して、設定済みのバックエンド経由で3Dモデル生成を試します。</p>
      <p>中止しても、バックエンド側で開始済みの生成処理が停止するとは限りません。</p>
      <label className="tripo-test-file">
        生成元の画像
        <input type="file" accept="image/*" onChange={handleFileChange} disabled={Boolean(controllerRef.current)} />
      </label>
      {file && <p className="tripo-test-filename">{file.name}</p>}
      <div className="tripo-test-actions">
        <button type="button" onClick={handleGenerate} disabled={!file || Boolean(controllerRef.current)}>
          {controllerRef.current ? '生成中…' : '生成を開始'}
        </button>
        {controllerRef.current && <button type="button" onClick={handleCancel}>中止</button>}
      </div>
      <p className="tripo-test-status" role="status" aria-live="polite">
        状態: <strong>{status}</strong>{progress > 0 ? ` (${progress}%)` : ''}
      </p>
      {modelUrl && (
        <p className="tripo-test-result">
          生成結果: <a href={modelUrl} target="_blank" rel="noreferrer">モデルを開く</a>
          <span>{modelUrl}</span>
        </p>
      )}
      {error && <p className="tripo-test-error" role="alert">{error}</p>}
    </section>
  );
}
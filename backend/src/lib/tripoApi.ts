declare const process: {
  env: Record<string, string | undefined>;
};

function getApiBase(): string {
  const apiBase = process.env.NEXT_PUBLIC_TRIPO_API_URL?.trim();
  if (!apiBase) {
    throw new Error("NEXT_PUBLIC_TRIPO_API_URL が設定されていません");
  }
  return apiBase.replace(/\/+$/, "");
}

export type GenerateResult = {
  modelUrl: string;
  taskId: string;
  mock?: boolean;
};

/**
 * 家具画像を S3 にアップロードし、Tripo3D（またはモック）で 3D モデルを生成する
 */
export async function generateFurnitureModel(
  file: File,
  onProgress?: (status: string, progress: number) => void
): Promise<GenerateResult> {
  const apiBase = getApiBase();

  // 1. S3 署名付き URL を取得
  onProgress?.("uploading", 10);
  const uploadUrlRes = await fetch(`${apiBase}/furniture/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type || "image/png",
    }),
  });
  if (!uploadUrlRes.ok) {
    throw new Error(`署名付きURLの取得に失敗しました (${uploadUrlRes.status})`);
  }
  const { uploadUrl, s3Key } = await uploadUrlRes.json();

  // 2. S3 に画像を直接 PUT アップロード
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || "image/png" },
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`S3への画像アップロードに失敗しました (${putRes.status})`);
  }

  // 3. 3D モデル生成タスクを開始
  onProgress?.("queued", 20);
  const genRes = await fetch(`${apiBase}/furniture/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ s3Key }),
  });
  if (!genRes.ok) {
    throw new Error(`生成開始に失敗しました (${genRes.status})`);
  }
  const { taskId } = await genRes.json();

  // 4. 完了するまで 3 秒おきにポーリング（最大 60 回 = 3 分）
  for (let i = 0; i < 60; i++) {
    const statusRes = await fetch(`${apiBase}/furniture/status/${taskId}`);
    if (!statusRes.ok) {
      throw new Error(`ステータス確認に失敗しました (${statusRes.status})`);
    }
    const data = await statusRes.json();

    onProgress?.(data.status, data.progress ?? 0);

    if (data.status === "success" && data.modelUrl) {
      return { modelUrl: data.modelUrl, taskId, mock: data.mock };
    }
    if (data.status === "failed" || data.status === "cancelled") {
      throw new Error(`3Dモデルの生成に失敗しました (${data.status})`);
    }

    await new Promise((r) => setTimeout(r, 3000));
  }

  throw new Error("生成がタイムアウトしました");
}
import type {
  DatasetMeta, ImportableFile, Limits, UploadSession, DatasetProfile, PredictionResponse, Preview, RunSummary, TrainedModel, TrainingDefaults, TrainingRun, TrainRequest,
} from "./types";

// Empty (default) = same origin: requests go to /api on this site and Next.js forwards them to the backend.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public details?: { field?: string; message?: string }[]) {
    super(message);
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, cache: "no-store" });
  } catch {
    throw new ApiError("Can't reach the API server. Is the backend running?", 0, "network");
  }
  if (res.status === 204) return undefined as T;
  if (res.status === 401 && typeof window !== "undefined" && !API_URL) {
    // Site login expired: send the visitor back to the login page, then return here.
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    throw new ApiError("Sign in required.", 401, "unauthorized");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(err?.message ?? `Request failed (${res.status})`, res.status, err?.code, Array.isArray(err?.details) ? err.details : undefined);
  }
  return body as T;
}

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  health: () => request<{ status: string; version: string }>("/api/health"),
  datasets: () => request<DatasetMeta[]>("/api/datasets"),
  dataset: (id: string) => request<DatasetMeta>(`/api/datasets/${id}`),
  deleteDataset: (id: string) => request<void>(`/api/datasets/${id}`, { method: "DELETE" }),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<DatasetMeta & { profile: DatasetProfile }>("/api/datasets/upload", { method: "POST", body: fd });
  },
  limits: () => request<Limits>("/api/limits"),
  createUpload: (filename: string, size_bytes: number) => request<UploadSession>("/api/uploads", json({ filename, size_bytes })),
  uploadState: (id: string) => request<UploadSession>(`/api/uploads/${id}`),
  putChunk: (id: string, index: number, body: Blob, signal?: AbortSignal) =>
    request<{ index: number; received: number; total_chunks: number }>(`/api/uploads/${id}/chunks/${index}`,
      { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body, signal }),
  completeUpload: (id: string) => request<DatasetMeta>(`/api/uploads/${id}/complete`, { method: "POST" }),
  cancelUpload: (id: string) => request<void>(`/api/uploads/${id}`, { method: "DELETE" }),
  importable: () => request<ImportableFile[]>("/api/datasets/importable"),
  importFile: (filename: string) => request<DatasetMeta>("/api/datasets/import", json({ filename })),
  preview: (id: string, page: number, pageSize = 25) => request<Preview>(`/api/datasets/${id}/preview?page=${page}&page_size=${pageSize}`),
  profile: (id: string) => request<DatasetProfile>(`/api/datasets/${id}/profile`),
  trainingDefaults: (id: string, target: string) =>
    request<TrainingDefaults>(`/api/datasets/${id}/training-defaults?target=${encodeURIComponent(target)}`),
  train: (body: TrainRequest) => request<TrainingRun>("/api/models/train", json(body)),
  run: (id: string) => request<TrainingRun>(`/api/models/train/${id}`),
  cancelRun: (id: string) => request<TrainingRun>(`/api/models/train/${id}/cancel`, { method: "POST" }),
  runs: () => request<RunSummary[]>("/api/models/runs"),
  models: () => request<TrainedModel[]>("/api/models"),
  predict: (run_id: string, model: string, inputs: Record<string, string | number>) =>
    request<PredictionResponse>("/api/predict", json({ run_id, model, inputs })),
};

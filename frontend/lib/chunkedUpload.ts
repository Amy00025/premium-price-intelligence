import { api, ApiError } from "./api";
import type { DatasetMeta } from "./types";

export interface UploadProgress {
  phase: "uploading" | "finalizing";
  sentBytes: number;
  totalBytes: number;
  bytesPerSecond: number;
  resumed: boolean;
}

const RESUME_KEY = "ppi.upload.resume.v1";
const PARALLEL = 3;
const RETRIES = 4;

type ResumeRecord = { uploadId: string; name: string; size: number; lastModified: number };

function fileKey(f: File) {
  return { name: f.name, size: f.size, lastModified: f.lastModified };
}

function loadResume(f: File): string | null {
  try {
    const r = JSON.parse(window.localStorage.getItem(RESUME_KEY) ?? "null") as ResumeRecord | null;
    const k = fileKey(f);
    return r && r.name === k.name && r.size === k.size && r.lastModified === k.lastModified ? r.uploadId : null;
  } catch {
    return null;
  }
}

function saveResume(f: File, uploadId: string | null) {
  try {
    if (uploadId) window.localStorage.setItem(RESUME_KEY, JSON.stringify({ uploadId, ...fileKey(f) }));
    else window.localStorage.removeItem(RESUME_KEY);
  } catch {
    /* storage unavailable: uploads still work, just not resumable across reloads */
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Uploads a file in fixed-size chunks (a few in parallel), retrying failed chunks
 * with backoff. If the same file was partially uploaded before (even before a page
 * reload), only the missing chunks are sent.
 */
export async function chunkedUpload(file: File, onProgress: (p: UploadProgress) => void, signal: AbortSignal): Promise<DatasetMeta> {
  let session = null;
  let resumed = false;
  const previous = loadResume(file);
  if (previous) {
    try {
      session = await api.uploadState(previous);
      resumed = session.received_chunks.length > 0;
    } catch {
      session = null; // expired or cleaned up — start over
    }
  }
  if (!session) session = await api.createUpload(file.name, file.size);
  saveResume(file, session.upload_id);

  const { upload_id: id, chunk_size: size, total_chunks: total } = session;
  const done = new Set(session.received_chunks);
  const chunkBytes = (i: number) => Math.min(size, file.size - i * size);
  let sent = [...done].reduce((a, i) => a + chunkBytes(i), 0);
  const started = performance.now();
  const startSent = sent;
  const report = () =>
    onProgress({ phase: "uploading", sentBytes: sent, totalBytes: file.size, resumed,
      bytesPerSecond: (sent - startSent) / Math.max(0.001, (performance.now() - started) / 1000) });
  report();

  const queue = Array.from({ length: total }, (_, i) => i).filter((i) => !done.has(i));
  const worker = async () => {
    while (queue.length) {
      if (signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
      const i = queue.shift()!;
      const blob = file.slice(i * size, i * size + chunkBytes(i));
      for (let attempt = 0; ; attempt++) {
        try {
          await api.putChunk(id, i, blob, signal);
          break;
        } catch (e) {
          if (signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
          const retryable = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
          if (!retryable || attempt >= RETRIES) throw e;
          await sleep(500 * 2 ** attempt);
        }
      }
      sent += chunkBytes(i);
      report();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, Math.max(1, queue.length)) }, worker));

  onProgress({ phase: "finalizing", sentBytes: file.size, totalBytes: file.size, bytesPerSecond: 0, resumed });
  const meta = await api.completeUpload(id);
  saveResume(file, null);
  return meta;
}

export async function cancelChunkedUpload(file: File) {
  const id = loadResume(file);
  saveResume(file, null);
  if (id) await api.cancelUpload(id).catch(() => {});
}

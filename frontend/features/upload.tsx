"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { cancelChunkedUpload, chunkedUpload, type UploadProgress } from "@/lib/chunkedUpload";
import { cx, fmtBytes, fmtDate } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";
import type { DatasetMeta } from "@/lib/types";
import { Alert, Button, Card, Progress, Spinner } from "@/components/ui";

function fmtDuration(s: number) {
  if (!Number.isFinite(s) || s <= 0) return "—";
  if (s < 60) return `${Math.ceil(s)}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${Math.round(s % 60)}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function Uploader({ onUploaded }: { onUploaded: (d: DatasetMeta) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const limits = useAsync(() => api.limits(), []);
  const maxBytes = limits.data?.max_upload_bytes ?? 5 * 1024 ** 3;
  const maxExcel = limits.data?.max_excel_bytes ?? 200 * 1024 ** 2;
  const busy = !!progress;

  // Warn before closing the tab mid-upload (the upload could still be resumed afterwards).
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [busy]);

  const handle = useCallback(async (f: File | undefined) => {
    if (!f || busy) return;
    setError(null);
    const ext = f.name.toLowerCase().split(".").pop();
    if (ext !== "csv" && ext !== "xlsx") return setError("Unsupported file type. Upload a .csv or .xlsx file.");
    if (ext === "xlsx" && f.size > maxExcel) return setError(`Excel files are limited to ${fmtBytes(maxExcel)}. Save large data as CSV instead.`);
    if (f.size > maxBytes) return setError(`File is larger than the ${fmtBytes(maxBytes)} limit.`);
    if (f.size === 0) return setError("The file is empty.");
    setFile(f);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const meta = await chunkedUpload(f, setProgress, ctrl.signal);
      onUploaded(meta);
    } catch (e) {
      if ((e as Error).name === "AbortError") setError(null);
      else setError(e instanceof ApiError ? e.message : "Upload failed. Select the same file again to resume.");
    } finally {
      setProgress(null);
      setFile(null);
      abort.current = null;
      if (input.current) input.current.value = "";
    }
  }, [busy, maxBytes, maxExcel, onUploaded]);

  const cancel = async () => {
    abort.current?.abort();
    if (file) await cancelChunkedUpload(file);
  };

  if (progress && file) {
    const pct = progress.sentBytes / progress.totalBytes;
    const eta = (progress.totalBytes - progress.sentBytes) / (progress.bytesPerSecond || Infinity);
    return (
      <Card className="p-5!" as="div">
        <p className="truncate text-sm font-semibold text-ink" title={file.name}>{file.name}</p>
        <p className="mb-3 text-xs text-muted">{fmtBytes(file.size)}{progress.resumed ? " · resumed" : ""}</p>
        {progress.phase === "uploading" ? (
          <>
            <Progress value={pct} label="Uploading" />
            <p className="mt-2 flex justify-between gap-2 text-xs text-muted"><span className="sr-only">Upload progress: </span>
              <span className="type-metric">{fmtBytes(progress.sentBytes)} of {fmtBytes(progress.totalBytes)}</span>
              <span className="type-metric">{progress.bytesPerSecond > 0 ? `${fmtBytes(progress.bytesPerSecond)}/s · ${fmtDuration(eta)} left` : "starting…"}</span>
            </p>
            <Button variant="secondary" className="mt-4 w-full py-2! text-xs" onClick={cancel}>Cancel upload</Button>
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted"><Spinner className="text-maroon" /> Finalizing upload…</p>
        )}
      </Card>
    );
  }

  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files[0]); }}
        className={cx(
          "group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
          drag ? "border-maroon bg-maroon-50" : "border-surface-300 bg-white hover:border-maroon/50 hover:bg-surface-50",
        )}
      >
        <input ref={input} type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => handle(e.target.files?.[0])} />
        <span className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-maroon text-gold shadow-lift transition group-hover:scale-105">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>
        </span>
        <span className="type-h4 text-ink">Drop a CSV or Excel file, or click to browse</span>
        <span className="mt-1 text-xs text-muted">CSV up to {fmtBytes(maxBytes)} · Excel up to {fmtBytes(maxExcel)} · uploads resume if interrupted</span>
      </label>
      {error && <div className="mt-3"><Alert tone="error" title="Couldn't upload that file">{error}</Alert></div>}
    </div>
  );
}

/** Files already on the server machine (PPI_DATA_DIR/import) can be processed without uploading. */
export function ImportCard({ onImported }: { onImported: (d: DatasetMeta) => void }) {
  const files = useAsync(() => api.importable(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (name: string) => {
    setBusy(name);
    setError(null);
    try {
      onImported(await api.importFile(name));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Import failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="p-4!">
      <div className="mb-2 flex items-center justify-between">
        <p className="label">Import from folder</p>
        <button className="text-xs font-medium text-maroon hover:underline" onClick={() => files.reload()}>Refresh</button>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-muted">
        Fastest for very large files: copy them into the project&apos;s <code className="rounded-sm bg-surface-100 px-1 font-mono">data/import/</code> folder, then import here. Nothing is uploaded and your file is left untouched.
      </p>
      {files.data?.length === 0 && <p className="text-xs text-muted-light">No CSV or Excel files in the folder.</p>}
      <ul className="space-y-1.5">
        {files.data?.map((f) => (
          <li key={f.filename} className="flex items-center justify-between gap-2 rounded-xl border border-surface-200 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium" title={f.filename}>{f.filename}</span>
              <span className="text-xs text-muted">{fmtBytes(f.size_bytes)} · {fmtDate(f.modified_at)}</span>
            </span>
            <Button variant="secondary" className="px-3! py-1.5! text-xs" loading={busy === f.filename} disabled={!!busy} onClick={() => run(f.filename)}>Import</Button>
          </li>
        ))}
      </ul>
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
    </Card>
  );
}

/** Polls a dataset while the server converts and profiles it. */
export function ProcessingCard({ dataset, onDone }: { dataset: DatasetMeta; onDone: (d: DatasetMeta) => void }) {
  const [meta, setMeta] = useState(dataset);
  const started = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (meta.status !== "processing") return;
    const t = setInterval(async () => {
      setElapsed((Date.now() - started.current) / 1000);
      try {
        const m = await api.dataset(meta.id);
        setMeta(m);
        if (m.status !== "processing") onDone(m);
      } catch { /* transient */ }
    }, 1000);
    return () => clearInterval(t);
  }, [meta.id, meta.status, onDone]);

  if (meta.status === "failed") {
    return <Alert tone="error" title={`Couldn't process ${meta.name}`}>{meta.error}</Alert>;
  }
  return (
    <div className="on-dark rounded-2xl border border-maroon-700 bg-linear-to-br from-ink via-ink-800 to-maroon-900 p-6 text-white shadow-lift" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Spinner className="h-5 w-5 text-gold" />
        <div>
          <p className="type-h3">Processing {meta.name}</p>
          <p className="text-sm text-white/70">{meta.stage} · {fmtBytes(meta.size_bytes)} · {fmtDuration(elapsed)} elapsed</p>
        </div>
      </div>
      <p className="mt-4 text-xs text-white/60">
        The file is converted to a compressed columnar format and profiled without loading it all into memory.
        Multi-GB files typically take under a few minutes. You can leave this page.
      </p>
    </div>
  );
}

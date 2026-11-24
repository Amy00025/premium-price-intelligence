"""Dataset storage and ingestion.

Each dataset lives in PPI_DATA_DIR/uploads/<id>/ (outside any public directory),
addressed only by server-generated IDs — user filenames are never used as paths:

    meta.json      status (processing | ready | failed), sizes, timestamps
    profile.json   schema & quality profile (once ready)
    data.parquet   parsed data, the single source for preview/profile/training

Large files are converted with DuckDB in a background thread, so requests return
immediately and the client polls the dataset's status.
"""

from __future__ import annotations

import json
import logging
import re
import shutil
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ids import is_valid_id, new_id
from ml.data.loading import ALLOWED_EXTENSIONS, DataLoadError
from ml.data.store import connect, ingest, preview as preview_rows, read_sample

logger = logging.getLogger("ppi.datasets")
_lock = threading.Lock()
_executor: ThreadPoolExecutor | None = None


def _pool() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        _executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ingest")
    return _executor


def safe_display_name(filename: str | None) -> str:
    name = Path(filename or "dataset").name
    name = re.sub(r"[^\w.\- ()]", "_", name)[:120]
    return name or "dataset"


def validate_file(filename: str | None, size: int) -> str:
    """Return the lowercase extension or raise a user-safe error."""
    s = get_settings()
    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppError("Unsupported file type. Upload a .csv or .xlsx file.", 415, "unsupported_type")
    if size <= 0:
        raise AppError("The file is empty.", 422, "empty_file")
    if ext == ".xlsx" and size > s.max_excel_mb * 1024 * 1024:
        raise AppError(f"Excel files are limited to {s.max_excel_mb:g} MB. Save large data as CSV instead.", 413, "file_too_large")
    if size > s.max_upload_bytes:
        raise AppError(f"File is larger than the {s.max_upload_mb / 1024:g} GB limit.", 413, "file_too_large")
    free = shutil.disk_usage(s.data_dir).free
    if free < size * 2.5:  # source + parquet + DuckDB spill space
        raise AppError("Not enough free disk space on the server to process this file.", 507, "insufficient_storage")
    return ext


def _dir(dataset_id: str) -> Path:
    if not is_valid_id(dataset_id):
        raise AppError("Dataset not found.", 404, "not_found")
    d = get_settings().uploads_dir / dataset_id
    if not (d / "meta.json").exists():
        raise AppError("Dataset not found.", 404, "not_found")
    return d


def _write_meta(d: Path, meta: dict) -> None:
    tmp = d / "meta.json.tmp"
    tmp.write_text(json.dumps(meta))
    tmp.replace(d / "meta.json")


def _update_meta(dataset_id: str, **changes) -> dict:
    with _lock:
        d = get_settings().uploads_dir / dataset_id
        meta = json.loads((d / "meta.json").read_text())
        meta.update(changes)
        _write_meta(d, meta)
        return meta


def create_dataset(display_name: str, ext: str, size: int, source: str) -> tuple[str, Path]:
    dataset_id = new_id()
    d = get_settings().uploads_dir / dataset_id
    d.mkdir(parents=True)
    _write_meta(d, {
        "id": dataset_id, "name": display_name, "format": ext.lstrip("."), "size_bytes": size, "source": source,
        "uploaded_at": datetime.now(timezone.utc).isoformat(), "status": "processing", "stage": "Queued",
        "error": None, "n_rows": None, "n_columns": None, "sampled": None,
    })
    return dataset_id, d


def _ingest_job(dataset_id: str, src: Path, ext: str, delete_source: bool) -> None:
    s = get_settings()
    d = s.uploads_dir / dataset_id
    try:
        profile, _ = ingest(src, ext, d, memory_limit=s.duckdb_memory_limit, temp_dir=s.tmp_dir / dataset_id,
                            progress=lambda stage: _update_meta(dataset_id, stage=stage))
        (d / "profile.json").write_text(json.dumps(profile))
        _update_meta(dataset_id, status="ready", stage="Ready", n_rows=profile["n_rows"],
                     n_columns=profile["n_columns"], sampled=profile.get("sampled"))
    except DataLoadError as e:
        _update_meta(dataset_id, status="failed", stage="Failed", error=str(e))
    except Exception:
        logger.exception("Ingestion of dataset %s failed", dataset_id)
        _update_meta(dataset_id, status="failed", stage="Failed", error="Processing failed due to an internal error.")
    finally:
        shutil.rmtree(s.tmp_dir / dataset_id, ignore_errors=True)
        if delete_source:
            src.unlink(missing_ok=True)  # the Parquet copy is the canonical data; don't keep a second multi-GB file


def start_ingestion(dataset_id: str, src: Path, ext: str, *, delete_source: bool, wait: bool = False) -> dict:
    future = _pool().submit(_ingest_job, dataset_id, src, ext, delete_source)
    if wait:
        future.result()
    return get_meta(dataset_id)


def recover_interrupted_ingestion() -> int:
    """Same idea as for training runs: processing can't survive a restart."""
    n = 0
    for meta in list_datasets():
        if meta["status"] == "processing":
            _update_meta(meta["id"], status="failed", stage="Interrupted",
                         error="Processing was interrupted by a server restart. Upload or import the file again.")
            n += 1
    return n


# ---------- direct (single-request) upload ----------

async def save_direct_upload(filename: str | None, file) -> dict:
    """Small files via one multipart request: streamed to disk, then processed synchronously."""
    s = get_settings()
    limit = int(s.max_direct_upload_mb * 1024 * 1024)
    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppError("Unsupported file type. Upload a .csv or .xlsx file.", 415, "unsupported_type")
    dataset_id, d = create_dataset(safe_display_name(filename), ext, 0, "upload")
    src = d / f"source{ext}"
    size = 0
    try:
        with src.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise AppError(f"Single-request uploads are limited to {s.max_direct_upload_mb:g} MB; "
                                   "use the chunked upload API (the web app does this automatically).", 413, "file_too_large")
                out.write(chunk)
        validate_file(filename, size)
    except AppError:
        shutil.rmtree(d, ignore_errors=True)
        raise
    _update_meta(dataset_id, size_bytes=size)
    meta = start_ingestion(dataset_id, src, ext, delete_source=True, wait=True)
    if meta["status"] == "failed":
        shutil.rmtree(d, ignore_errors=True)
        raise AppError(meta["error"] or "Could not process the file.", 422, "parse_error")
    return {**meta, "profile": get_profile(dataset_id)}


# ---------- import from server folder ----------

def list_importable() -> list[dict]:
    root = get_settings().import_dir
    out = []
    for p in sorted(root.iterdir()) if root.exists() else []:
        if p.is_file() and not p.is_symlink() and p.suffix.lower() in ALLOWED_EXTENSIONS and not p.name.startswith("."):
            st = p.stat()
            out.append({"filename": p.name, "size_bytes": st.st_size,
                        "modified_at": datetime.fromtimestamp(st.st_mtime, timezone.utc).isoformat()})
    return out


def import_file(filename: str) -> dict:
    root = get_settings().import_dir.resolve()
    if not filename or "/" in filename or "\\" in filename or filename.startswith("."):
        raise AppError("Invalid file name.", 422, "invalid_filename")
    path = root / filename
    if not path.is_file() or path.is_symlink() or path.resolve().parent != root:
        raise AppError("File not found in the import folder.", 404, "not_found")
    size = path.stat().st_size
    ext = validate_file(filename, size)
    dataset_id, _ = create_dataset(safe_display_name(filename), ext, size, "import")
    return start_ingestion(dataset_id, path, ext, delete_source=False)  # never delete the user's own file


# ---------- read ----------

def get_meta(dataset_id: str) -> dict:
    return json.loads((_dir(dataset_id) / "meta.json").read_text())


def _ready(dataset_id: str) -> Path:
    meta = get_meta(dataset_id)
    if meta["status"] == "processing":
        raise AppError("The dataset is still being processed.", 409, "not_ready")
    if meta["status"] == "failed":
        raise AppError(meta.get("error") or "This dataset failed to process.", 409, "failed")
    return _dir(dataset_id)


def get_profile(dataset_id: str) -> dict:
    return json.loads((_ready(dataset_id) / "profile.json").read_text())


def parquet_path(dataset_id: str) -> Path:
    return _ready(dataset_id) / "data.parquet"


def load_sample(dataset_id: str, columns: list[str], n: int, seed: int, not_null: str | None) -> tuple[pd.DataFrame, int]:
    s = get_settings()
    tmp = s.tmp_dir / f"read-{new_id()}"
    con = connect(s.duckdb_memory_limit, tmp)
    try:
        return read_sample(con, parquet_path(dataset_id), n, seed, columns, not_null)
    finally:
        con.close()
        shutil.rmtree(tmp, ignore_errors=True)


def list_datasets() -> list[dict]:
    root = get_settings().uploads_dir
    out = []
    for d in root.iterdir() if root.exists() else []:
        m = d / "meta.json"
        if d.is_dir() and is_valid_id(d.name) and m.exists():
            out.append(json.loads(m.read_text()))
    out.sort(key=lambda m: m["uploaded_at"], reverse=True)
    return out


def preview(dataset_id: str, page: int, page_size: int) -> dict:
    meta = get_meta(dataset_id)
    path = parquet_path(dataset_id)
    total = meta["n_rows"] or 0
    total_pages = max(1, -(-total // page_size))
    page = min(page, total_pages)
    con = connect(get_settings().duckdb_memory_limit)
    try:
        chunk = preview_rows(con, path, page, page_size)
    finally:
        con.close()
    rows = json.loads(chunk.to_json(orient="records", date_format="iso", default_handler=str))
    return {"page": page, "page_size": page_size, "total_rows": total, "total_pages": total_pages,
            "columns": list(map(str, chunk.columns)), "rows": rows}


def delete_dataset(dataset_id: str) -> None:
    meta = get_meta(dataset_id)
    if meta["status"] == "processing":
        raise AppError("Wait for processing to finish before deleting.", 409, "not_ready")
    shutil.rmtree(_dir(dataset_id))

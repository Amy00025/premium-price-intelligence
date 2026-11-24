"""Resumable chunked uploads for files up to several GB.

Flow:  POST /api/uploads            → {upload_id, chunk_size, total_chunks}
       PUT  /api/uploads/{id}/chunks/{i}   (raw bytes, any order, retry-safe)
       GET  /api/uploads/{id}       → which chunks arrived (for resuming)
       POST /api/uploads/{id}/complete      → dataset (status "processing")

Each chunk is written at its own offset in a pre-sized file, so chunks can be
retried or sent out of order. Sessions idle for 24 h are cleaned up.
"""

from __future__ import annotations

import json
import os
import shutil
import threading
import time
from pathlib import Path

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ids import is_valid_id, new_id
from app.services import datasets

STALE_SECONDS = 24 * 3600
_lock = threading.Lock()


def _session_dir(upload_id: str) -> Path:
    if not is_valid_id(upload_id):
        raise AppError("Upload session not found.", 404, "not_found")
    d = get_settings().incoming_dir / upload_id
    if not (d / "state.json").exists():
        raise AppError("Upload session not found or expired.", 404, "not_found")
    return d


def _read(d: Path) -> dict:
    return json.loads((d / "state.json").read_text())


def _write(d: Path, state: dict) -> None:
    tmp = d / "state.json.tmp"
    tmp.write_text(json.dumps(state))
    tmp.replace(d / "state.json")


def cleanup_stale() -> None:
    root = get_settings().incoming_dir
    now = time.time()
    for d in root.iterdir() if root.exists() else []:
        state = d / "state.json"
        try:
            if d.is_dir() and now - state.stat().st_mtime > STALE_SECONDS:
                shutil.rmtree(d, ignore_errors=True)
        except FileNotFoundError:
            continue


def _public(upload_id: str, state: dict) -> dict:
    return {
        "upload_id": upload_id, "filename": state["display_name"], "size_bytes": state["size"],
        "chunk_size": state["chunk_size"], "total_chunks": state["total_chunks"],
        "received_chunks": sorted(state["received"]), "complete": len(state["received"]) == state["total_chunks"],
    }


def create_session(filename: str, size: int) -> dict:
    cleanup_stale()
    ext = datasets.validate_file(filename, size)
    s = get_settings()
    chunk = s.chunk_bytes
    upload_id = new_id()
    d = s.incoming_dir / upload_id
    d.mkdir(parents=True)
    with (d / "file.part").open("wb") as f:
        f.truncate(size)  # sparse, pre-sized: chunks are written at their offsets
    state = {"display_name": datasets.safe_display_name(filename), "ext": ext, "size": size,
             "chunk_size": chunk, "total_chunks": -(-size // chunk), "received": [], "created_at": time.time()}
    _write(d, state)
    return _public(upload_id, state)


def get_session(upload_id: str) -> dict:
    return _public(upload_id, _read(_session_dir(upload_id)))


def expected_chunk_size(state: dict, index: int) -> int:
    if index < 0 or index >= state["total_chunks"]:
        raise AppError("Chunk index out of range.", 422, "invalid_chunk")
    if index == state["total_chunks"] - 1:
        return state["size"] - index * state["chunk_size"]
    return state["chunk_size"]


def chunk_target(upload_id: str, index: int) -> tuple[Path, int, int]:
    """Validate a chunk request; returns (file, offset, expected length)."""
    d = _session_dir(upload_id)
    state = _read(d)
    length = expected_chunk_size(state, index)
    return d / "file.part", index * state["chunk_size"], length


def write_chunk(upload_id: str, index: int, data: bytes) -> dict:
    path, offset, length = chunk_target(upload_id, index)
    if len(data) != length:
        raise AppError(f"Chunk {index} must be exactly {length} bytes (got {len(data)}).", 422, "invalid_chunk")
    fd = os.open(path, os.O_WRONLY)
    try:
        written = os.pwrite(fd, data, offset)
    finally:
        os.close(fd)
    if written != length:
        raise AppError("Could not write chunk to disk.", 500, "write_failed")
    d = path.parent
    with _lock:
        state = _read(d)
        if index not in state["received"]:
            state["received"].append(index)
        _write(d, state)
    return {"index": index, "received": len(state["received"]), "total_chunks": state["total_chunks"]}


def cancel(upload_id: str) -> None:
    shutil.rmtree(_session_dir(upload_id), ignore_errors=True)


def complete(upload_id: str) -> dict:
    d = _session_dir(upload_id)
    state = _read(d)
    missing = state["total_chunks"] - len(state["received"])
    if missing:
        raise AppError(f"{missing} chunk(s) have not been uploaded yet.", 409, "incomplete_upload")
    part = d / "file.part"
    if part.stat().st_size != state["size"]:
        raise AppError("Uploaded size does not match the declared size.", 409, "size_mismatch")
    dataset_id, ds_dir = datasets.create_dataset(state["display_name"], state["ext"], state["size"], "upload")
    src = ds_dir / f"source{state['ext']}"
    part.replace(src)  # same filesystem → instant move, no copy of a multi-GB file
    shutil.rmtree(d, ignore_errors=True)
    return datasets.start_ingestion(dataset_id, src, state["ext"], delete_source=True)

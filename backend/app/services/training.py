"""Training runs, each in its own OS process so they can be cancelled instantly.

* POST /api/models/train returns immediately; clients poll GET /api/models/train/{run_id}.
* A small thread pool (PPI_MAX_TRAINING_WORKERS) limits how many runs execute at once;
  each pool thread supervises one child process.
* The child starts its own process group, so cancelling kills the run *and* the parallel
  CV/tuning worker processes it spawned — no waiting for a long model fit to finish.
* Progress and results are exchanged through run.json (atomic writes), so the API process
  never blocks on the child.
"""

from __future__ import annotations

import json
import logging
import multiprocessing as mp
import os
import signal
import threading
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import joblib

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ids import is_valid_id, new_id
from app.services import datasets
from ml.training.trainer import TrainingConfig, TrainingError, train_models, validate_config

logger = logging.getLogger("ppi.training")
TERMINAL = ("completed", "failed", "cancelled")
ACTIVE = ("queued", "running", "cancelling")
KILL_GRACE_SECONDS = 5

_lock = threading.Lock()
_executor: ThreadPoolExecutor | None = None
_procs: dict[str, mp.process.BaseProcess] = {}
_cancel_requested: set[str] = set()


def _pool() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        _executor = ThreadPoolExecutor(max_workers=get_settings().max_training_workers, thread_name_prefix="train")
    return _executor


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _run_dir(run_id: str) -> Path:
    if not is_valid_id(run_id):
        raise AppError("Training run not found.", 404, "not_found")
    return get_settings().runs_dir / run_id


def _write(run_id: str, record: dict) -> None:
    d = _run_dir(run_id)
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / f"run.json.{os.getpid()}.{threading.get_ident()}.tmp"
    tmp.write_text(json.dumps(record))
    tmp.replace(d / "run.json")


def get_run(run_id: str) -> dict:
    f = _run_dir(run_id) / "run.json"
    if not f.exists():
        raise AppError("Training run not found.", 404, "not_found")
    return json.loads(f.read_text())


def list_runs() -> list[dict]:
    root = get_settings().runs_dir
    out = []
    for d in root.iterdir() if root.exists() else []:
        f = d / "run.json"
        if d.is_dir() and is_valid_id(d.name) and f.exists():
            out.append(json.loads(f.read_text()))
    out.sort(key=lambda r: r["created_at"], reverse=True)
    return out


# ---------------------------------------------------------------- API-process side

def start_run(dataset_id: str, cfg: TrainingConfig) -> dict:
    meta = datasets.get_meta(dataset_id)  # 404s for unknown datasets
    profile = datasets.get_profile(dataset_id)  # 409s while still processing
    types = {c["name"]: c["inferred_type"] for c in profile["columns"]}
    uniques = {c["name"]: c["unique"] for c in profile["columns"]}
    cap = get_settings().max_train_rows
    if cfg.max_rows > cap:
        raise AppError(f"max_rows cannot exceed {cap:,} on this server.", 422, "invalid_training_config")

    # Validate from the schema so obvious mistakes return a 422 immediately, before any data is read.
    try:
        validate_config(cfg, list(types), types, uniques.get(cfg.target))
    except TrainingError as e:
        raise AppError(str(e), 422, "invalid_training_config") from e

    run_id = new_id()
    record = {
        "id": run_id, "dataset_id": dataset_id, "dataset_name": meta["name"],
        "status": "queued", "stage": "Queued", "progress": 0.0, "config": cfg.__dict__,
        "created_at": _now(), "finished_at": None, "error": None, "result": None,
    }
    _write(run_id, record)
    _pool().submit(_supervise, run_id, dataset_id, cfg, types)
    return record


def _finish_cancel(run_id: str) -> None:
    rec = get_run(run_id)
    rec.update(status="cancelled", stage="Cancelled", error=None, result=None, finished_at=_now())
    _write(run_id, rec)
    for f in _run_dir(run_id).glob("*.joblib"):  # never leave half-written model files behind
        f.unlink(missing_ok=True)


def _supervise(run_id: str, dataset_id: str, cfg: TrainingConfig, types: dict) -> None:
    with _lock:
        if run_id in _cancel_requested:  # cancelled while still queued (already recorded)
            _cancel_requested.discard(run_id)
            return
        proc = mp.get_context("spawn").Process(
            target=_child_main, args=(run_id, dataset_id, cfg, types), name=f"train-{run_id[:8]}")
        proc.start()
        _procs[run_id] = proc
    proc.join()

    with _lock:
        _procs.pop(run_id, None)
        cancelled = run_id in _cancel_requested
        _cancel_requested.discard(run_id)
    if cancelled:
        _finish_cancel(run_id)
        return
    rec = get_run(run_id)
    if rec["status"] not in TERMINAL:  # the child died without recording an outcome
        hint = " (it may have run out of memory — try fewer training rows)" if proc.exitcode and proc.exitcode < 0 else ""
        rec.update(status="failed", stage="Failed", finished_at=_now(),
                   error=f"The training process stopped unexpectedly{hint}.")
        _write(run_id, rec)


def _kill_group(proc: mp.process.BaseProcess) -> None:
    """SIGTERM the run's whole process group (run + its CV workers); SIGKILL stragglers."""
    def send(sig):
        try:
            os.killpg(proc.pid, sig)  # the child called setsid(), so pgid == pid
        except (ProcessLookupError, PermissionError):
            if proc.is_alive():
                os.kill(proc.pid, sig)  # setsid() hadn't run yet

    send(signal.SIGTERM)

    def escalate():
        proc.join(KILL_GRACE_SECONDS)
        try:
            os.killpg(proc.pid, signal.SIGKILL)  # also reaps any worker that ignored SIGTERM
        except (ProcessLookupError, PermissionError):
            pass

    threading.Thread(target=escalate, daemon=True).start()


def cancel_run(run_id: str) -> dict:
    rec = get_run(run_id)
    if rec["status"] in TERMINAL:
        raise AppError(f"This run has already {rec['status']}.", 409, "not_active")
    with _lock:
        _cancel_requested.add(run_id)
        proc = _procs.get(run_id)
        rec = get_run(run_id)
        if proc is None:
            # Not started yet (queued) or no live process in this server: done immediately.
            # A queued run stays in _cancel_requested so its supervisor skips it.
            if rec["status"] != "queued":
                _cancel_requested.discard(run_id)
            _finish_cancel(run_id)
            return get_run(run_id)
        rec.update(status="cancelling", stage="Cancelling")
        _write(run_id, rec)
    _kill_group(proc)
    return rec


def recover_interrupted_runs() -> int:
    """Any run still active at startup belonged to a previous server process (whose child
    processes exit on their own when orphaned). Record that instead of showing it as running."""
    n = 0
    for r in list_runs():
        if r["status"] == "cancelling":
            r.update(status="cancelled", stage="Cancelled", finished_at=_now())
        elif r["status"] in ("queued", "running"):
            r.update(status="failed", stage="Interrupted", finished_at=_now(),
                     error="Interrupted because the server restarted. Start the run again.")
        else:
            continue
        _write(r["id"], r)
        n += 1
    return n


def load_pipeline(run_id: str, model_key: str):
    run = get_run(run_id)
    if run["status"] != "completed" or model_key not in (run["result"] or {}).get("models", {}):
        raise AppError("That trained model is not available.", 404, "not_found")
    # Only artifacts this server wrote are ever loaded; users cannot upload model files.
    return run, joblib.load(_run_dir(run_id) / f"{model_key}.joblib")


# ---------------------------------------------------------------- child-process side

def _exit_if_orphaned(parent_pid: int) -> None:
    """If the API server dies, stop this run and its workers instead of running on unseen."""
    while True:
        time.sleep(2)
        if os.getppid() != parent_pid:
            os.killpg(0, signal.SIGKILL)


def _child_main(run_id: str, dataset_id: str, cfg: TrainingConfig, types: dict) -> None:
    os.setsid()  # own process group → cancel can signal the run and every worker it spawns
    logging.basicConfig(level=logging.INFO)
    warnings.filterwarnings("ignore", category=RuntimeWarning, message=".*encountered in matmul")
    threading.Thread(target=_exit_if_orphaned, args=(os.getppid(),), daemon=True).start()

    def save(**changes) -> None:
        rec = get_run(run_id)
        if rec["status"] in ("cancelling", "cancelled"):
            os._exit(0)  # cancellation won the race; the supervisor finalises the record
        rec.update(changes)
        _write(run_id, rec)

    try:
        save(status="running", stage="Loading data", progress=0.01)
        df, available = datasets.load_sample(dataset_id, [cfg.target, *cfg.features], cfg.max_rows,
                                             cfg.random_state, not_null=cfg.target)
        result, pipelines = train_models(
            df, cfg, types, lambda stage, frac: save(status="running", stage=stage, progress=round(frac, 3)),
            population_rows=available)
        d = _run_dir(run_id)
        for key, pipe in pipelines.items():
            joblib.dump(pipe, d / f"{key}.joblib")
        save(status="completed", stage="Completed", progress=1.0, result=result, finished_at=_now())
    except TrainingError as e:
        save(status="failed", stage="Failed", error=str(e), finished_at=_now())
    except Exception:
        logger.exception("Training run %s failed", run_id)
        save(status="failed", stage="Failed", error="Training failed due to an internal error. Check server logs.",
             finished_at=_now())
    finally:
        _shutdown_and_exit()


def _shutdown_and_exit() -> None:
    """joblib keeps its parallel workers alive for reuse (~5 min idle), which would keep this
    process — and the training slot it occupies — busy long after the run finished. The
    outcome is already in run.json, so stop the workers and exit right away."""
    try:
        from joblib.externals.loky import reusable_executor
        executor = getattr(reusable_executor, "_executor", None)
        if executor is not None:
            executor.shutdown(wait=True, kill_workers=True)
    except Exception:
        logger.exception("Could not shut down parallel workers cleanly")
    logging.shutdown()
    os._exit(0)

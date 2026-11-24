from __future__ import annotations

from fastapi import APIRouter, File, Path as PathParam, Query, Request, UploadFile
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.errors import AppError
from app.schemas.api import (
    DatasetMeta, HealthResponse, ImportableFile, ImportRequest, PredictRequest, TrainingDefaults, TrainRequest,
    UploadResponse, UploadSession, UploadSessionCreate,
)
from app.services import datasets, prediction, training, uploads
from ml.data.profiling import default_feature_exclusions
from ml.models.registry import MODELS
from ml.training.trainer import TrainingConfig

VERSION = "0.1.0"
router = APIRouter(prefix="/api")


@router.get("/health", response_model=HealthResponse, tags=["system"])
def health():
    return {"status": "ok", "version": VERSION}


@router.get("/models/catalog", tags=["models"])
def model_catalog():
    """The three supported model families and what they do."""
    return [{"key": s.key, "label": s.label, "description": s.description, "needs_scaling": s.needs_scaling}
            for s in MODELS.values()]


# ---------- datasets ----------

@router.post("/datasets/upload", response_model=UploadResponse, tags=["datasets"], status_code=201)
async def upload_dataset(file: UploadFile = File(...)):
    """Single-request upload for small files (≤ PPI_MAX_DIRECT_UPLOAD_MB), processed before responding.
    For large files use the chunked `/api/uploads` flow or `/api/datasets/import`."""
    return await datasets.save_direct_upload(file.filename, file)


@router.get("/limits", tags=["system"])
def limits():
    s = get_settings()
    return {"max_upload_bytes": s.max_upload_bytes, "max_excel_bytes": int(s.max_excel_mb * 1024 * 1024),
            "chunk_size": s.chunk_bytes, "default_train_rows": s.default_train_rows, "max_train_rows": s.max_train_rows}


# ---------- chunked uploads (large files) ----------

@router.post("/uploads", response_model=UploadSession, tags=["uploads"], status_code=201)
def create_upload(req: UploadSessionCreate):
    """Start a resumable chunked upload. Then PUT each chunk and POST .../complete."""
    return uploads.create_session(req.filename, req.size_bytes)


@router.get("/uploads/{upload_id}", response_model=UploadSession, tags=["uploads"])
def get_upload(upload_id: str):
    """Which chunks have arrived — use this to resume an interrupted upload."""
    return uploads.get_session(upload_id)


@router.put("/uploads/{upload_id}/chunks/{index}", tags=["uploads"])
async def put_chunk(request: Request, upload_id: str, index: int = PathParam(..., ge=0)):
    """Raw chunk bytes as the request body (Content-Type: application/octet-stream)."""
    _, _, expected = uploads.chunk_target(upload_id, index)
    buf = bytearray()
    async for part in request.stream():
        buf.extend(part)
        if len(buf) > expected:
            raise AppError(f"Chunk {index} must be exactly {expected} bytes.", 413, "invalid_chunk")
    return await run_in_threadpool(uploads.write_chunk, upload_id, index, bytes(buf))


@router.post("/uploads/{upload_id}/complete", response_model=DatasetMeta, tags=["uploads"], status_code=202)
def complete_upload(upload_id: str):
    """Assemble the upload and start processing. Poll GET /api/datasets/{id} until status is "ready"."""
    return uploads.complete(upload_id)


@router.delete("/uploads/{upload_id}", status_code=204, tags=["uploads"])
def cancel_upload(upload_id: str):
    uploads.cancel(upload_id)


# ---------- import from the server's data/import folder ----------

@router.get("/datasets/importable", response_model=list[ImportableFile], tags=["datasets"])
def importable_files():
    """CSV/XLSX files placed in the server's import folder (PPI_DATA_DIR/import)."""
    return datasets.list_importable()


@router.post("/datasets/import", response_model=DatasetMeta, tags=["datasets"], status_code=202)
def import_dataset(req: ImportRequest):
    """Process a file from the import folder without uploading it. The file itself is left untouched."""
    return datasets.import_file(req.filename)


@router.get("/datasets", response_model=list[DatasetMeta], tags=["datasets"])
def list_datasets():
    return datasets.list_datasets()


@router.get("/datasets/{dataset_id}", response_model=DatasetMeta, tags=["datasets"])
def get_dataset(dataset_id: str):
    return datasets.get_meta(dataset_id)


@router.delete("/datasets/{dataset_id}", status_code=204, tags=["datasets"])
def delete_dataset(dataset_id: str):
    datasets.delete_dataset(dataset_id)


@router.get("/datasets/{dataset_id}/preview", tags=["datasets"])
def preview_dataset(dataset_id: str, page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=200)):
    return datasets.preview(dataset_id, page, page_size)


@router.get("/datasets/{dataset_id}/profile", tags=["datasets"])
def profile_dataset(dataset_id: str):
    return datasets.get_profile(dataset_id)


@router.get("/datasets/{dataset_id}/training-defaults", response_model=TrainingDefaults, tags=["datasets"])
def training_defaults(dataset_id: str, target: str = Query(..., min_length=1)):
    """Suggested features for a chosen target, with reasons for each default exclusion."""
    profile = datasets.get_profile(dataset_id)
    names = [c["name"] for c in profile["columns"]]
    if target not in names:
        raise AppError(f"Column '{target}' is not in this dataset.", 422, "invalid_target")
    excluded = default_feature_exclusions(profile, target)
    return {"target": target, "suggested_features": [n for n in names if n != target and n not in excluded],
            "excluded": excluded}


# ---------- training ----------

@router.post("/models/train", tags=["models"], status_code=202)
def start_training(req: TrainRequest):
    """Start a background training run. Poll GET /api/models/train/{run_id} for status."""
    cfg = TrainingConfig(
        target=req.target, features=req.features, models=list(req.models), test_size=req.test_size,
        random_state=req.random_state, cv_folds=req.cv_folds, tune=req.tune,
        target_unit=(req.target_unit or None), max_rows=req.max_rows, n_jobs=get_settings().training_jobs,
        hyperparameters=req.hyperparameters.model_dump(),
    )
    return training.start_run(req.dataset_id, cfg)


@router.get("/models/train/{run_id}", tags=["models"])
def get_training_run(run_id: str):
    return training.get_run(run_id)


@router.post("/models/train/{run_id}/cancel", tags=["models"])
def cancel_training_run(run_id: str):
    """Stop a queued or running training run immediately. Partial model files are discarded.
    Status becomes "cancelling" and then "cancelled" within a few seconds."""
    return training.cancel_run(run_id)


@router.get("/models/runs", tags=["models"])
def list_training_runs():
    """All runs (newest first) without the heavy per-point diagnostics."""
    out = []
    for r in training.list_runs():
        summary = {k: v for k, v in r.items() if k != "result"}
        if r.get("result"):
            res = r["result"]
            summary["result_summary"] = {
                "target": res["target"], "target_unit": res.get("target_unit"), "best_model": res["best_model"],
                "n_features": len(res["features"]), "split": res["split"],
                "models": {k: {"label": m["label"], "test_metrics": m["test_metrics"], "cv_rmse_mean": m["cv_rmse_mean"]}
                           for k, m in res["models"].items()},
                "baseline": res["baseline"]["test_metrics"], "trained_at": res["trained_at"],
            }
        out.append(summary)
    return out


@router.get("/models", tags=["models"])
def list_trained_models():
    """Every trained model available for prediction."""
    out = []
    for r in training.list_runs():
        if r["status"] != "completed":
            continue
        res = r["result"]
        for key, m in res["models"].items():
            out.append({
                "run_id": r["id"], "model": key, "label": m["label"], "dataset_name": r["dataset_name"],
                "target": res["target"], "target_unit": res.get("target_unit"), "test_metrics": m["test_metrics"],
                "is_best": key == res["best_model"], "trained_at": res["trained_at"],
                "feature_schema": res["feature_schema"],
            })
    return out


# ---------- prediction ----------

@router.post("/predict", tags=["prediction"])
def predict(req: PredictRequest):
    return prediction.predict(req.run_id, req.model, req.inputs)

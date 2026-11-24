"""Application settings, read from environment variables (see ../.env.example)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]


def _path(env: str, default: str) -> Path:
    """Relative paths are resolved against the project root, not the working directory."""
    p = Path(os.getenv(env, default))
    return (p if p.is_absolute() else PROJECT_ROOT / p).resolve()


def _list(value: str) -> list[str]:
    return [v.strip() for v in value.split(",") if v.strip()]


@dataclass(frozen=True)
class Settings:
    data_dir: Path = field(default_factory=lambda: _path("PPI_DATA_DIR", "data"))
    artifacts_dir: Path = field(default_factory=lambda: _path("PPI_ARTIFACTS_DIR", "artifacts"))
    # Chunked uploads / folder import: CSV up to 5 GB by default. Excel is parsed in memory, so it has its own cap.
    max_upload_mb: float = field(default_factory=lambda: float(os.getenv("PPI_MAX_UPLOAD_MB", "5120")))
    max_excel_mb: float = field(default_factory=lambda: float(os.getenv("PPI_MAX_EXCEL_MB", "200")))
    # Single-request multipart uploads (API/curl convenience) are processed synchronously.
    max_direct_upload_mb: float = field(default_factory=lambda: float(os.getenv("PPI_MAX_DIRECT_UPLOAD_MB", "100")))
    # 8 MB stays under common reverse-proxy body limits (Next.js rewrites cap requests at 10 MB).
    chunk_mb: float = field(default_factory=lambda: float(os.getenv("PPI_CHUNK_MB", "8")))
    duckdb_memory_limit: str = field(default_factory=lambda: os.getenv("PPI_DUCKDB_MEMORY", "4GB"))
    default_train_rows: int = field(default_factory=lambda: int(os.getenv("PPI_DEFAULT_TRAIN_ROWS", "250000")))
    max_train_rows: int = field(default_factory=lambda: int(os.getenv("PPI_MAX_TRAIN_ROWS", "2000000")))
    cors_origins: list[str] = field(
        default_factory=lambda: _list(os.getenv("PPI_CORS_ORIGINS", "http://localhost:3000"))
    )
    # CPU cores used inside one training run (CV/tuning fits run in parallel). Default: all but one.
    training_jobs: int = field(default_factory=lambda: int(os.getenv("PPI_TRAINING_JOBS", str(max(1, (os.cpu_count() or 2) - 1)))))
    max_training_workers: int = field(
        default_factory=lambda: int(os.getenv("PPI_MAX_TRAINING_WORKERS", "1"))
    )

    @property
    def max_upload_bytes(self) -> int:
        return int(self.max_upload_mb * 1024 * 1024)

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def incoming_dir(self) -> Path:
        """Partially uploaded files (chunked uploads in progress)."""
        return self.data_dir / "incoming"

    @property
    def import_dir(self) -> Path:
        """Drop large files here to import them without uploading through the browser."""
        return self.data_dir / "import"

    @property
    def tmp_dir(self) -> Path:
        return self.data_dir / "tmp"

    @property
    def chunk_bytes(self) -> int:
        return max(1024, int(self.chunk_mb * 1024 * 1024))

    @property
    def runs_dir(self) -> Path:
        return self.artifacts_dir / "runs"


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
        for d in (_settings.uploads_dir, _settings.incoming_dir, _settings.import_dir, _settings.tmp_dir):
            d.mkdir(parents=True, exist_ok=True)
        _settings.runs_dir.mkdir(parents=True, exist_ok=True)
    return _settings


def reset_settings() -> None:
    """Used by tests after changing environment variables."""
    global _settings
    _settings = None

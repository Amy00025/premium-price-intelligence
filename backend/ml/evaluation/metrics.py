"""Regression metrics and diagnostics computed on held-out data."""

from __future__ import annotations

import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def regression_metrics(y_true, y_pred) -> dict:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(np.sqrt(mean_squared_error(y_true, y_pred))),
        "r2": float(r2_score(y_true, y_pred)) if len(y_true) > 1 else None,
    }


def residual_histogram(residuals, bins: int = 30) -> list[dict]:
    r = np.asarray(residuals, dtype=float)
    r = r[np.isfinite(r)]
    if r.size == 0:
        return []
    counts, edges = np.histogram(r, bins=min(bins, max(5, int(np.sqrt(r.size)))))
    return [{"start": float(edges[i]), "end": float(edges[i + 1]), "count": int(counts[i])} for i in range(len(counts))]


def prediction_sample(y_true, y_pred, max_points: int = 1000, seed: int = 0) -> list[dict]:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    idx = np.arange(len(y_true))
    if len(idx) > max_points:
        idx = np.random.default_rng(seed).choice(idx, size=max_points, replace=False)
    return [{"actual": float(y_true[i]), "predicted": float(y_pred[i]), "residual": float(y_true[i] - y_pred[i])} for i in idx]

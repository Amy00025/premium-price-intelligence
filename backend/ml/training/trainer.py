"""End-to-end training: split → (optional) tuning with CV on the training split →
fit → evaluate on the held-out test split → save pipeline + metadata.

Design rules enforced here:
* One common train/test split (fixed seed) for every model → fair comparison.
* Preprocessing lives inside each Pipeline, so it is fitted on training folds only.
* The test split is never used for tuning or model selection; the "recommended"
  model is chosen by cross-validated RMSE on the training split.
"""

from __future__ import annotations

import time
import warnings
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable

import numpy as np
import pandas as pd
import sklearn
from sklearn.base import clone
from sklearn.exceptions import ConvergenceWarning
from sklearn.inspection import permutation_importance
from sklearn.model_selection import KFold, RandomizedSearchCV, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline

from ml.data.profiling import leakage_hints
from ml.evaluation.metrics import prediction_sample, regression_metrics, residual_histogram
from ml.models.registry import MODELS
from ml.preprocessing.pipeline import PREPROCESSING_VERSION, build_preprocessor, split_feature_types

MIN_TRAIN_ROWS = 30
SMALL_DATA_ROWS = 200
NN_RELIABLE_ROWS = 500
TUNING_ITERATIONS = 8
# Cross-validation and tuning run on at most this many training rows; the final model is
# then fitted on the full training split. Keeps multi-hundred-thousand-row runs tractable.
CV_MAX_ROWS = 20_000
LARGE_CV_FOLDS = 3


class TrainingError(ValueError):
    """User-safe training failure."""


@dataclass
class TrainingConfig:
    target: str
    features: list[str]
    models: list[str]
    test_size: float = 0.2
    random_state: int = 42
    cv_folds: int = 5
    tune: bool = True
    target_unit: str | None = None
    max_rows: int = 250_000
    hyperparameters: dict[str, dict] = field(default_factory=dict)
    # Parallel workers for cross-validation / tuning / permutation importance (-1 = all cores).
    n_jobs: int = 1


ProgressFn = Callable[[str, float], None]


def _feature_schema(X_train: pd.DataFrame, numeric: list[str], categorical: list[str]) -> list[dict]:
    schema = []
    for f in X_train.columns:
        if f in numeric:
            s = X_train[f].astype(float)
            schema.append({
                "name": f, "type": "numeric", "required": True,
                "min": float(s.min()), "max": float(s.max()), "median": float(s.median()),
                "is_integer": bool(np.all(np.mod(s.dropna(), 1) == 0)),
            })
        else:
            cats = sorted({str(v) for v in X_train[f].dropna().unique()})
            schema.append({"name": f, "type": "categorical", "required": True, "categories": cats})
    return schema


def _permutation_importance(pipe, X_test, y_test, seed: int, n_jobs: int = 1) -> list[dict]:
    if len(X_test) > 1500:
        X_test = X_test.sample(1500, random_state=seed)
        y_test = y_test.loc[X_test.index]
    result = permutation_importance(pipe, X_test, y_test, n_repeats=3, random_state=seed,
                                    scoring="neg_root_mean_squared_error", n_jobs=n_jobs)
    rows = [{"feature": f, "importance": float(m), "std": float(s)}
            for f, m, s in zip(X_test.columns, result.importances_mean, result.importances_std)]
    rows.sort(key=lambda r: -r["importance"])
    return rows


def _native_importance(pipe) -> list[dict] | None:
    model = pipe.named_steps["model"]
    if not hasattr(model, "feature_importances_"):
        return None
    names = pipe.named_steps["preprocess"].get_feature_names_out()
    rows = [{"feature": str(n), "importance": float(v)} for n, v in zip(names, model.feature_importances_)]
    rows.sort(key=lambda r: -r["importance"])
    return rows[:30]


def validate_config(cfg: TrainingConfig, columns: list[str], column_types: dict[str, str],
                    target_unique: int | None = None) -> None:
    """Checks that need only the schema, so bad requests fail fast before any data is read."""
    if cfg.target not in columns:
        raise TrainingError(f"Target column '{cfg.target}' is not in the dataset.")
    if cfg.target in cfg.features:
        raise TrainingError("The target cannot also be a feature.")
    missing = [f for f in cfg.features if f not in columns]
    if missing:
        raise TrainingError(f"Unknown feature columns: {', '.join(missing)}")
    if not cfg.features:
        raise TrainingError("Select at least one feature.")
    unknown_models = [m for m in cfg.models if m not in MODELS]
    if unknown_models or not cfg.models:
        raise TrainingError("Select one or more of: " + ", ".join(MODELS))
    if column_types.get(cfg.target) != "numeric":
        raise TrainingError(f"Target '{cfg.target}' is not numeric, so this is not a regression task.")
    if target_unique is not None and target_unique < 10:
        raise TrainingError(f"Target '{cfg.target}' has only {target_unique} distinct values — it looks categorical, not a continuous price.")


def prepare_data(df: pd.DataFrame, cfg: TrainingConfig, column_types: dict[str, str]) -> tuple[pd.DataFrame, pd.Series, list[str]]:
    notes: list[str] = []
    validate_config(cfg, list(df.columns), column_types)
    y = pd.to_numeric(df[cfg.target], errors="coerce")
    if y.nunique() < 10:
        raise TrainingError(f"Target '{cfg.target}' has only {y.nunique()} distinct values — it looks categorical, not a continuous price.")

    keep = y.notna() & np.isfinite(y)
    dropped = int((~keep).sum())
    if dropped:
        notes.append(f"{dropped} row(s) with a missing or non-finite target were excluded.")
    X = df.loc[keep, cfg.features].copy()
    y = y.loc[keep].astype(float)
    if len(X) < MIN_TRAIN_ROWS:
        raise TrainingError(f"Only {len(X)} usable rows; at least {MIN_TRAIN_ROWS} are needed to train and evaluate honestly.")
    return X, y, notes


def train_models(df: pd.DataFrame, cfg: TrainingConfig, column_types: dict[str, str],
                 progress: ProgressFn | None = None, population_rows: int | None = None) -> tuple[dict, dict[str, Pipeline]]:
    """Returns (results metadata, fitted pipelines keyed by model).

    population_rows: rows with a non-missing target in the full dataset, when `df` is a sample of it.
    """
    report = progress or (lambda stage, frac: None)
    started = time.time()
    report("Preparing data", 0.02)

    X, y, notes = prepare_data(df, cfg, column_types)
    if population_rows and population_rows > len(df):
        notes.insert(0, f"Trained on a reproducible random sample of {len(df):,} of {population_rows:,} rows with a known target "
                        f"(seed {cfg.random_state}). Increase 'max training rows' to use more data.")
    warnings_out: list[str] = []
    n = len(X)
    if n < SMALL_DATA_ROWS:
        warnings_out.append(f"Small dataset ({n} rows): metrics will vary a lot with the split; treat them as rough.")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=cfg.test_size, random_state=cfg.random_state
    )
    n_train = len(X_train)
    numeric, categorical = split_feature_types(X_train, cfg.features, column_types)
    folds = max(2, min(cfg.cv_folds, n_train // 10))
    if n_train > CV_MAX_ROWS and folds > LARGE_CV_FOLDS:
        folds = LARGE_CV_FOLDS  # each fold already has thousands of rows; more folds mostly add time
    cv = KFold(n_splits=folds, shuffle=True, random_state=cfg.random_state)
    tune = cfg.tune and n_train >= 100
    if cfg.tune and not tune:
        notes.append("Hyperparameter tuning skipped: too few training rows for reliable cross-validated search.")
    if n_train > CV_MAX_ROWS:
        cv_idx = X_train.sample(CV_MAX_ROWS, random_state=cfg.random_state).index
        X_cv, y_cv = X_train.loc[cv_idx], y_train.loc[cv_idx]
        notes.append(f"Cross-validation{' and tuning' if tune else ''} used {folds} folds on a random {CV_MAX_ROWS:,}-row subset of the "
                     f"training split to keep training time reasonable; final models were then fitted on all {n_train:,} training rows.")
    else:
        X_cv, y_cv = X_train, y_train

    for hint in leakage_hints(pd.concat([X_train, y_train.rename(cfg.target)], axis=1), cfg.target, cfg.features):
        warnings_out.append("Possible leakage: " + hint["message"])

    # Baseline: always predict the training-set mean.
    baseline_pred = np.full(len(y_test), float(y_train.mean()))
    baseline = regression_metrics(y_test, baseline_pred)

    results: dict[str, dict] = {}
    pipelines: dict[str, Pipeline] = {}
    total = len(cfg.models)
    for i, key in enumerate(cfg.models):
        spec = MODELS[key]
        base_frac = 0.05 + 0.9 * i / total
        step = 0.9 / total
        report(f"Training {spec.label}", base_frac)
        model_warnings: list[str] = []
        if key == "neural_network" and n_train < NN_RELIABLE_ROWS:
            model_warnings.append(
                f"Only {n_train} training rows: neural networks usually need more data; results may be unstable."
            )
        params = cfg.hyperparameters.get(key, {})
        pipe = Pipeline([
            ("preprocess", build_preprocessor(numeric, categorical, scale_numeric=spec.needs_scaling,
                                              encoding=spec.encoding(n_train))),
            ("model", spec.build(params, cfg.random_state, n_train, categorical)),
        ])

        t0 = time.time()
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", ConvergenceWarning)
            # numpy 2.0 + Apple Accelerate emits spurious matmul RuntimeWarnings on every MLP
            # step; recording thousands of them is very slow. Real divergence is caught below
            # by the non-finite prediction check.
            warnings.filterwarnings("ignore", category=RuntimeWarning, message=".*encountered in matmul")
            best_params: dict[str, Any] = {}
            if tune:
                space = {f"model__{k}": v for k, v in spec.search_space(n_train).items()}
                search = RandomizedSearchCV(
                    pipe, space, n_iter=TUNING_ITERATIONS, cv=cv, random_state=cfg.random_state,
                    scoring="neg_root_mean_squared_error", n_jobs=cfg.n_jobs, refit=True, error_score="raise",
                )
                search.fit(X_cv, y_cv)
                pipe = search.best_estimator_
                if X_cv is not X_train:
                    pipe = clone(pipe).fit(X_train, y_train)
                best_params = {
                    k.removeprefix("model__").removeprefix("regressor__"): _jsonable(v)
                    for k, v in search.best_params_.items()
                }
                fold_scores = np.array([-search.cv_results_[f"split{j}_test_score"][search.best_index_] for j in range(folds)])
                cv_rmse_mean, cv_rmse_std = float(fold_scores.mean()), float(fold_scores.std())
            else:
                report(f"Cross-validating {spec.label}", base_frac + step * 0.3)
                scores = -cross_val_score(pipe, X_cv, y_cv, cv=cv, scoring="neg_root_mean_squared_error", n_jobs=cfg.n_jobs)
                cv_rmse_mean, cv_rmse_std = float(scores.mean()), float(scores.std())
                pipe.fit(X_train, y_train)
        if any(issubclass(w.category, ConvergenceWarning) for w in caught):
            model_warnings.append("The optimiser did not fully converge; consider more iterations or different settings.")
        fit_seconds = time.time() - t0

        report(f"Evaluating {spec.label}", base_frac + step * 0.8)
        y_pred = pipe.predict(X_test)
        if not np.all(np.isfinite(y_pred)):
            raise TrainingError(f"{spec.label} produced non-finite predictions (training diverged). Try a lower learning rate.")
        train_metrics = regression_metrics(y_train, pipe.predict(X_train))
        test_metrics = regression_metrics(y_test, y_pred)
        residuals = y_test.to_numpy() - y_pred

        if test_metrics["r2"] is not None and test_metrics["r2"] > 0.999:
            model_warnings.append("Near-perfect test R² — check for target leakage before trusting this model.")
        if test_metrics["rmse"] >= baseline["rmse"]:
            model_warnings.append("This model does not beat the predict-the-mean baseline on the test set.")
        if train_metrics["r2"] is not None and test_metrics["r2"] is not None and train_metrics["r2"] - test_metrics["r2"] > 0.15:
            model_warnings.append("Large gap between training and test R² suggests overfitting.")

        model_obj = pipe.named_steps["model"]
        results[key] = {
            "key": key,
            "label": spec.label,
            "estimator": type(model_obj).__name__ if key != "neural_network" else "MLPRegressor (scaled target)",
            "hyperparameters": {**_estimator_summary(model_obj), **best_params},
            "tuned": tune,
            "test_metrics": test_metrics,
            "train_metrics": train_metrics,
            "cv_rmse_mean": cv_rmse_mean,
            "cv_rmse_std": cv_rmse_std,
            "cv_folds": folds,
            "fit_seconds": round(fit_seconds, 2),
            "predictions": prediction_sample(y_test, y_pred, seed=cfg.random_state),
            "residual_histogram": residual_histogram(residuals),
            "permutation_importance": _permutation_importance(pipe, X_test, y_test, cfg.random_state, cfg.n_jobs),
            "native_importance": _native_importance(pipe),
            "warnings": model_warnings,
        }
        pipelines[key] = pipe

    best = min(results.values(), key=lambda r: r["cv_rmse_mean"])
    report("Saving artifacts", 0.97)
    meta = {
        "target": cfg.target,
        "target_unit": cfg.target_unit,
        "features": cfg.features,
        "numeric_features": numeric,
        "categorical_features": categorical,
        "feature_schema": _feature_schema(X_train, numeric, categorical),
        "split": {"test_size": cfg.test_size, "random_state": cfg.random_state,
                  "n_train": n_train, "n_test": len(X_test), "n_total": n},
        "data_rows": {"used": n, "available": population_rows or n, "cv_rows": len(X_cv)},
        "cv_folds": folds,
        "tuning": {"enabled": tune, "iterations": TUNING_ITERATIONS if tune else 0},
        "preprocessing_version": PREPROCESSING_VERSION,
        "sklearn_version": sklearn.__version__,
        "baseline": {"description": "Predicts the training-set mean for every row.",
                     "train_mean": float(y_train.mean()), "test_metrics": baseline},
        "target_summary": {"mean": float(y.mean()), "std": float(y.std()), "min": float(y.min()), "max": float(y.max())},
        "models": results,
        "best_model": best["key"],
        "best_model_reason": (
            f"{best['label']} has the lowest cross-validated RMSE on the training split "
            f"({best['cv_rmse_mean']:.4g} ± {best['cv_rmse_std']:.4g}). The test set was not used to choose it."
        ),
        "notes": notes,
        "warnings": warnings_out,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "duration_seconds": round(time.time() - started, 2),
    }
    return meta, pipelines


def _jsonable(v):
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        return float(v)
    if isinstance(v, tuple):
        return list(v)
    return v


def _estimator_summary(model) -> dict:
    inner = getattr(model, "regressor", model)
    keys = ["max_depth", "min_samples_leaf", "n_estimators", "max_iter", "learning_rate", "subsample",
            "hidden_layer_sizes", "alpha", "learning_rate_init", "early_stopping"]
    params = inner.get_params()
    return {k: _jsonable(params[k]) for k in keys if k in params}

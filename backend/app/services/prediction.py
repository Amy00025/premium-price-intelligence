"""Validate prediction inputs strictly against the trained feature schema and
predict with the exact fitted pipeline (preprocessing + model)."""

from __future__ import annotations

import math

import pandas as pd

from app.core.errors import AppError
from app.services.training import load_pipeline


def validate_inputs(schema: list[dict], target: str, values: dict) -> tuple[dict, list[str]]:
    errors, warnings, clean = [], [], {}
    if target in values:
        errors.append({"field": target, "message": "The target variable cannot be supplied as an input."})
    known = {f["name"] for f in schema}
    for extra in sorted(set(values) - known - {target}):
        errors.append({"field": extra, "message": "Not a feature of this model."})

    for f in schema:
        name = f["name"]
        raw = values.get(name)
        if raw is None or (isinstance(raw, str) and raw.strip() == ""):
            errors.append({"field": name, "message": "Required."})
            continue
        if f["type"] == "numeric":
            try:
                v = float(raw)
            except (TypeError, ValueError):
                errors.append({"field": name, "message": "Must be a number."})
                continue
            if not math.isfinite(v):
                errors.append({"field": name, "message": "Must be a finite number."})
                continue
            if f.get("is_integer") and v != int(v):
                errors.append({"field": name, "message": "Must be a whole number."})
                continue
            if v < f["min"] or v > f["max"]:
                warnings.append(f"'{name}' = {v:g} is outside the training range [{f['min']:g}, {f['max']:g}]; the estimate is an extrapolation.")
            clean[name] = v
        else:
            v = str(raw)
            if v not in f["categories"]:
                errors.append({"field": name, "message": "Not one of the categories seen in training."})
                continue
            clean[name] = v
    if errors:
        raise AppError("Some inputs are invalid.", 422, "invalid_input", errors)
    return clean, warnings


def predict(run_id: str, model_key: str, values: dict) -> dict:
    run, pipe = load_pipeline(run_id, model_key)
    result = run["result"]
    clean, warnings = validate_inputs(result["feature_schema"], result["target"], values)
    frame = pd.DataFrame([clean], columns=result["features"])
    for f in result["numeric_features"]:
        frame[f] = frame[f].astype(float)
    pred = float(pipe.predict(frame)[0])
    m = result["models"][model_key]["test_metrics"]
    return {
        "run_id": run_id,
        "model": model_key,
        "model_label": result["models"][model_key]["label"],
        "target": result["target"],
        "unit": result.get("target_unit"),
        "prediction": pred,
        "test_mae": m["mae"],
        "test_rmse": m["rmse"],
        "warnings": warnings,
        "disclaimer": "This is a model estimate based on historical data, not a guaranteed price.",
    }

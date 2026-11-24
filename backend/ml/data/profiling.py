"""Schema and data-quality profiling.

Everything here is derived from the uploaded data. Heuristic flags (possible ID,
possible date, leakage hints, target candidates) are *suggestions* that the user
confirms in the UI — nothing is assumed silently.
"""

from __future__ import annotations

import math
import re
from typing import Any

import numpy as np
import pandas as pd

HIGH_CARDINALITY_ABS = 50
HIGH_CARDINALITY_RATIO = 0.5
ID_UNIQUE_RATIO = 0.95
TARGET_NAME_HINTS = ("premium", "price", "charge", "cost", "amount", "fee", "rate", "value")
ID_NAME_PATTERN = re.compile(r"(^id$|_id$|^id_|\bid\b|uuid|identifier|^index$|policy.?(no|num|number)|customer.?(no|num|number))", re.I)
DATE_NAME_PATTERN = re.compile(r"(date|time|timestamp|_at$|^dt_|year_month)", re.I)


def _clean(value: Any) -> Any:
    """Make a value JSON-safe (no NaN/inf, numpy types → Python)."""
    if value is None:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        f = float(value)
        return None if math.isnan(f) or math.isinf(f) else f
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    return value


def _is_datetime_like(s: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(s):
        return True
    if not (s.dtype == object or pd.api.types.is_string_dtype(s)):
        return False
    sample = s.dropna().astype(str).head(200)
    if sample.empty or not sample.str.contains(r"[-/:]").mean() > 0.8:
        return False
    parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
    return parsed.notna().mean() > 0.9


def infer_column_type(s: pd.Series) -> str:
    """One of: numeric, boolean, categorical, datetime, text."""
    non_null = s.dropna()
    if pd.api.types.is_bool_dtype(s) or (len(non_null) > 0 and set(non_null.unique()) <= {True, False}):
        return "boolean"
    if pd.api.types.is_numeric_dtype(s):
        return "numeric"
    if _is_datetime_like(s):
        return "datetime"
    n_unique = non_null.nunique()
    if len(non_null) and non_null.astype(str).str.len().mean() > 40 and n_unique / len(non_null) > 0.5:
        return "text"
    return "categorical"


def _histogram(s: pd.Series, bins: int = 20) -> list[dict]:
    values = pd.to_numeric(s, errors="coerce").dropna().to_numpy(dtype=float)
    values = values[np.isfinite(values)]
    if values.size == 0:
        return []
    if np.unique(values).size == 1:
        return [{"start": float(values[0]), "end": float(values[0]), "count": int(values.size)}]
    counts, edges = np.histogram(values, bins=min(bins, max(5, int(np.sqrt(values.size)))))
    return [
        {"start": float(edges[i]), "end": float(edges[i + 1]), "count": int(counts[i])}
        for i in range(len(counts))
    ]


def profile_column(name: str, s: pd.Series, n_rows: int) -> dict:
    col_type = infer_column_type(s)
    non_null = s.dropna()
    n_unique = int(non_null.nunique())
    missing = int(s.isna().sum())
    unique_ratio = n_unique / max(len(non_null), 1)

    flags: list[str] = []
    is_integer_like = pd.api.types.is_integer_dtype(s) or (
        col_type == "numeric" and len(non_null) > 0 and np.all(np.mod(non_null.to_numpy(dtype=float), 1) == 0)
    )
    if n_unique <= 1:
        flags.append("constant")
    if ID_NAME_PATTERN.search(name) and unique_ratio > 0.5:
        flags.append("possible_id")
    elif unique_ratio >= ID_UNIQUE_RATIO and len(non_null) >= 20 and (
        col_type in ("categorical", "text") or (is_integer_like and s.is_monotonic_increasing)
    ):
        flags.append("possible_id")
    if col_type == "datetime" or (DATE_NAME_PATTERN.search(name) and col_type != "numeric"):
        flags.append("possible_date")
    if col_type in ("categorical", "text") and (
        n_unique > HIGH_CARDINALITY_ABS or (unique_ratio > HIGH_CARDINALITY_RATIO and len(non_null) >= 20)
    ):
        flags.append("high_cardinality")
    if missing / max(n_rows, 1) > 0.4:
        flags.append("mostly_missing")

    out: dict[str, Any] = {
        "name": name,
        "dtype": str(s.dtype),
        "inferred_type": col_type,
        "missing": missing,
        "missing_pct": round(100 * missing / max(n_rows, 1), 2),
        "unique": n_unique,
        "flags": flags,
        "stats": None,
        "top_values": None,
        "histogram": None,
    }

    if col_type == "numeric":
        num = pd.to_numeric(s, errors="coerce")
        desc = num.describe()
        out["stats"] = {
            "mean": _clean(desc.get("mean")),
            "std": _clean(desc.get("std")),
            "min": _clean(desc.get("min")),
            "q25": _clean(desc.get("25%")),
            "median": _clean(desc.get("50%")),
            "q75": _clean(desc.get("75%")),
            "max": _clean(desc.get("max")),
            "skew": _clean(num.skew()) if len(non_null) > 2 else None,
            "is_integer": bool(is_integer_like),
        }
        out["histogram"] = _histogram(num)
    else:
        vc = non_null.astype(str).value_counts().head(15)
        out["top_values"] = [{"value": str(k), "count": int(v)} for k, v in vc.items()]
    return out


def target_candidates(columns: list[dict]) -> list[dict]:
    """Numeric, non-ID, non-constant columns, ranked by name hints then variance.

    This is a suggestion list only. The user must confirm the target.
    """
    out = []
    for c in columns:
        if c["inferred_type"] != "numeric" or "possible_id" in c["flags"] or "constant" in c["flags"]:
            continue
        lname = c["name"].lower()
        hint = next((h for h in TARGET_NAME_HINTS if h in lname), None)
        out.append({"name": c["name"], "name_hint": hint, "unique": c["unique"]})
    out.sort(key=lambda c: (c["name_hint"] is None, -c["unique"]))
    return out


def correlation_matrix(df: pd.DataFrame, numeric_cols: list[str], max_cols: int = 20) -> dict | None:
    cols = numeric_cols[:max_cols]
    if len(cols) < 2:
        return None
    corr = df[cols].apply(pd.to_numeric, errors="coerce").corr(method="pearson")
    return {
        "columns": cols,
        "values": [[_clean(v) for v in row] for row in corr.to_numpy()],
        "truncated": len(numeric_cols) > max_cols,
    }


def profile_dataframe(df: pd.DataFrame, notes: list[str] | None = None) -> dict:
    n_rows, n_cols = df.shape
    columns = [profile_column(str(c), df[c], n_rows) for c in df.columns]
    numeric_cols = [c["name"] for c in columns if c["inferred_type"] == "numeric" and "constant" not in c["flags"]]
    return {
        "n_rows": int(n_rows),
        "n_columns": int(n_cols),
        "duplicate_rows": int(df.duplicated().sum()),
        "total_missing": int(df.isna().sum().sum()),
        "columns": columns,
        "target_candidates": target_candidates(columns),
        "correlations": correlation_matrix(df, numeric_cols),
        "notes": list(notes or []),
    }


def default_feature_exclusions(profile: dict, target: str) -> dict[str, str]:
    """Columns excluded from features by default, with a reason the UI shows.

    The user can override any of these.
    """
    reasons: dict[str, str] = {}
    for c in profile["columns"]:
        name = c["name"]
        if name == target:
            continue
        flags = c["flags"]
        if "possible_id" in flags:
            reasons[name] = "Looks like an identifier (unique per row); IDs rarely generalise and can leak."
        elif "constant" in flags:
            reasons[name] = "Constant column — carries no information."
        elif "possible_date" in flags or c["inferred_type"] == "datetime":
            reasons[name] = "Date/time column — excluded by default to avoid time leakage; engineer features explicitly if needed."
        elif c["inferred_type"] == "text":
            reasons[name] = "Free text — not supported by the tabular pipeline."
        elif "high_cardinality" in flags:
            reasons[name] = f"High-cardinality category ({c['unique']} distinct values) — one-hot encoding would be sparse and overfit."
    return reasons


def leakage_hints(df: pd.DataFrame, target: str, features: list[str], threshold: float = 0.98) -> list[dict]:
    """Features whose absolute correlation with the target is suspiciously high."""
    y = pd.to_numeric(df[target], errors="coerce")
    hints = []
    for f in features:
        x = df[f]
        if not pd.api.types.is_numeric_dtype(x) or pd.api.types.is_bool_dtype(x):
            continue
        r = pd.to_numeric(x, errors="coerce").corr(y)
        if r is not None and not math.isnan(r) and abs(r) >= threshold:
            hints.append({
                "feature": f,
                "correlation": round(float(r), 4),
                "message": f"'{f}' has correlation {r:.3f} with the target — check it is not derived from the target.",
            })
    return hints

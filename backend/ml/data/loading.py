"""Safe parsing of uploaded tabular files (CSV / XLSX) into a pandas DataFrame."""

from __future__ import annotations

import io
import re

import numpy as np
import pandas as pd

ALLOWED_EXTENSIONS = {".csv", ".xlsx"}
MAX_COLUMNS = 500
MIN_ROWS = 2


class DataLoadError(ValueError):
    """Raised with a user-safe message when a file cannot be parsed."""


def _looks_binary(sample: bytes) -> bool:
    return b"\x00" in sample


def _read_csv(content: bytes) -> pd.DataFrame:
    if _looks_binary(content[:8192]):
        raise DataLoadError("The file does not look like a text CSV file.")
    last_err: Exception | None = None
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            text = content.decode(encoding)
        except UnicodeDecodeError as e:
            last_err = e
            continue
        try:
            df = pd.read_csv(io.StringIO(text), sep=None, engine="python")
        except Exception as e:  # pandas raises many parser error types
            last_err = e
            continue
        return df
    raise DataLoadError(f"Could not parse CSV file ({type(last_err).__name__}).")


def _read_xlsx(content: bytes) -> pd.DataFrame:
    if not content.startswith(b"PK"):
        raise DataLoadError("The file does not look like a valid .xlsx workbook.")
    try:
        # openpyxl reads values only; no macros or formulas are executed.
        return pd.read_excel(io.BytesIO(content), engine="openpyxl", sheet_name=0)
    except Exception as e:
        raise DataLoadError(f"Could not parse Excel workbook ({type(e).__name__}).") from e


_NUMERIC_LIKE = re.compile(r"^\s*[-+]?[$€£₹¥]?\s*[-+]?[\d,]*\.?\d+\s*%?\s*$")


def coerce_numeric_like(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """Convert text columns such as "$1,234.50" to numbers when nearly all values parse.

    Returns the frame and human-readable notes describing each conversion.
    """
    notes: list[str] = []
    out = df.copy()
    for col in out.columns:
        s = out[col]
        if not (s.dtype == object or pd.api.types.is_string_dtype(s)):
            continue
        non_null = s.dropna().astype(str)
        if non_null.empty:
            continue
        matches = non_null.str.match(_NUMERIC_LIKE)
        if matches.mean() < 0.98:
            continue
        cleaned = non_null.str.replace(r"[\s,$€£₹¥%]", "", regex=True)
        parsed = pd.to_numeric(cleaned, errors="coerce")
        if parsed.notna().mean() < 0.98:
            continue
        has_symbols = (non_null != cleaned).any()
        out[col] = pd.to_numeric(s.astype(str).str.replace(r"[\s,$€£₹¥%]", "", regex=True), errors="coerce")
        out.loc[s.isna(), col] = np.nan
        if has_symbols:
            notes.append(f"Column '{col}' contained formatted numbers (symbols/thousand separators) and was converted to numeric.")
        else:
            notes.append(f"Column '{col}' was stored as text but contains numbers; converted to numeric.")
    return out, notes


def load_table(content: bytes, extension: str) -> tuple[pd.DataFrame, list[str]]:
    extension = extension.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise DataLoadError("Unsupported file type. Upload a .csv or .xlsx file.")
    if not content:
        raise DataLoadError("The uploaded file is empty.")

    df = _read_csv(content) if extension == ".csv" else _read_xlsx(content)

    # Normalise column names: strings, trimmed, unique, non-empty.
    cols: list[str] = []
    seen: dict[str, int] = {}
    for i, c in enumerate(df.columns):
        name = str(c).strip() if c is not None else ""
        if not name or name.lower().startswith("unnamed:"):
            name = f"column_{i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 0
        cols.append(name)
    df.columns = cols

    df = df.dropna(how="all").dropna(axis=1, how="all").reset_index(drop=True)
    if df.shape[1] > MAX_COLUMNS:
        raise DataLoadError(f"The file has {df.shape[1]} columns; the limit is {MAX_COLUMNS}.")
    if len(df) < MIN_ROWS or df.shape[1] < 2:
        raise DataLoadError("The file needs at least two data rows and two columns.")

    df, notes = coerce_numeric_like(df)
    return df, notes

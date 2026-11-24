"""Out-of-core dataset storage with DuckDB + Parquet.

Multi-GB CSVs are converted to a compressed columnar Parquet file without ever
being loaded fully into memory. Profiling computes exact counts over the full
file and uses a deterministic random sample only for distributions, correlations
and other per-row heuristics. Training reads a deterministic sample of just the
needed columns.
"""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Callable

import duckdb
import numpy as np
import pandas as pd

from ml.data.loading import DataLoadError, MAX_COLUMNS, MIN_ROWS, coerce_numeric_like, load_table
from ml.data.profiling import profile_dataframe

PROFILE_SAMPLE_ROWS = 200_000
NUMERIC_TYPES = ("TINYINT", "SMALLINT", "INTEGER", "BIGINT", "HUGEINT", "UTINYINT", "USMALLINT",
                 "UINTEGER", "UBIGINT", "FLOAT", "DOUBLE", "REAL")
_NUMERIC_LIKE_RE = r"^\s*[-+]?[$€£₹¥]?\s*[-+]?[\d,]*\.?\d+\s*%?\s*$"
_STRIP_RE = r"[\s,$€£₹¥%]"

Progress = Callable[[str], None]


def q_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def q_str(value: str | Path) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def connect(memory_limit: str = "4GB", temp_dir: Path | None = None, threads: int | None = None) -> duckdb.DuckDBPyConnection:
    con = duckdb.connect(database=":memory:")
    con.execute(f"SET memory_limit = {q_str(memory_limit)}")
    con.execute("SET preserve_insertion_order = false")  # lets large COPYs stream with less memory
    if temp_dir is not None:
        temp_dir.mkdir(parents=True, exist_ok=True)
        con.execute(f"SET temp_directory = {q_str(temp_dir)}")
    if threads:
        con.execute(f"SET threads = {int(threads)}")
    return con


def _is_numeric_type(t: str) -> bool:
    t = t.upper()
    return t.startswith(NUMERIC_TYPES) or t.startswith("DECIMAL")


def _normalise_names(names: list[str]) -> list[str]:
    out, seen = [], {}
    for i, raw in enumerate(names):
        name = str(raw).strip()
        if not name or name.lower().startswith("unnamed:") or re.fullmatch(r"column\d+", name):
            name = f"column_{i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 0
        out.append(name)
    return out


def _csv_relation_sql(path: Path, *, all_varchar: bool, encoding: str | None) -> str:
    opts = ["header = true", "auto_detect = true", "sample_size = 100000", "normalize_names = false"]
    if all_varchar:
        opts.append("all_varchar = true")
    if encoding:
        opts.append(f"encoding = {q_str(encoding)}")
    return f"read_csv({q_str(path)}, {', '.join(opts)})"


def _describe(con, relation_sql: str) -> list[tuple[str, str]]:
    return [(r[0], r[1]) for r in con.execute(f"DESCRIBE SELECT * FROM {relation_sql}").fetchall()]


def _numeric_like_columns(con, relation_sql: str, varchar_cols: list[str]) -> dict[str, dict]:
    """Text columns where ≥98% of non-null values look like (formatted) numbers."""
    if not varchar_cols:
        return {}
    parts = []
    for i, c in enumerate(varchar_cols):
        qc = q_ident(c)
        parts.append(
            f"count({qc}) AS nn{i}, "
            f"count(*) FILTER (WHERE regexp_full_match({qc}, {q_str(_NUMERIC_LIKE_RE)})) AS m{i}, "
            f"count(*) FILTER (WHERE {qc} IS NOT NULL AND {qc} <> regexp_replace({qc}, {q_str(_STRIP_RE)}, '', 'g')) AS s{i}"
        )
    row = con.execute(f"SELECT {', '.join(parts)} FROM (SELECT * FROM {relation_sql} LIMIT 100000)").fetchone()
    out = {}
    for i, c in enumerate(varchar_cols):
        nn, m, s = row[3 * i], row[3 * i + 1], row[3 * i + 2]
        if nn and m / nn >= 0.98:
            out[c] = {"has_symbols": s > 0}
    return out


def _select_list(cols: list[tuple[str, str]], names: list[str], numeric_like: dict[str, dict]) -> str:
    select = []
    for (orig, _t), new in zip(cols, names):
        qo = q_ident(orig)
        if orig in numeric_like:
            select.append(f"TRY_CAST(regexp_replace({qo}, {q_str(_STRIP_RE)}, '', 'g') AS DOUBLE) AS {q_ident(new)}")
        else:
            select.append(f"{qo} AS {q_ident(new)}")
    return ", ".join(select)


def csv_to_parquet(src: Path, dest: Path, con, progress: Progress) -> list[str]:
    """Stream a CSV of any size into Parquet. Returns user-facing notes."""
    progress("Detecting columns and types")
    found, last_err = None, None
    for encoding in (None, "latin-1"):
        rel = _csv_relation_sql(src, all_varchar=False, encoding=encoding)
        try:
            found = (rel, _describe(con, rel), encoding)
            break
        except duckdb.Error as e:
            last_err = e
    if found is None:
        raise DataLoadError(f"Could not parse CSV file ({type(last_err).__name__}).")
    rel, cols, encoding = found

    if len(cols) > MAX_COLUMNS:
        raise DataLoadError(f"The file has {len(cols)} columns; the limit is {MAX_COLUMNS}.")
    if len(cols) < 2:
        raise DataLoadError("The file needs at least two columns. Check the delimiter and header row.")
    names = _normalise_names([c for c, _ in cols])
    numeric_like = _numeric_like_columns(con, rel, [c for c, t in cols if t.upper() == "VARCHAR"])

    notes: list[str] = []
    progress("Converting to columnar format (multi-GB files can take a few minutes)")
    copy = "COPY (SELECT {sel} FROM {rel}) TO " + q_str(dest) + " (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 122880)"
    try:
        con.execute(copy.format(sel=_select_list(cols, names, numeric_like), rel=rel))
    except duckdb.ConversionException:
        # Types sniffed from the first 100k rows didn't hold later in the file: re-read every
        # column as text; numeric-looking columns are still converted per column.
        rel = _csv_relation_sql(src, all_varchar=True, encoding=encoding)
        cols = _describe(con, rel)
        numeric_like = _numeric_like_columns(con, rel, [c for c, _ in cols])
        notes.append("Column types were inconsistent within the file, so it was re-read as text and numeric columns were detected per column.")
        try:
            con.execute(copy.format(sel=_select_list(cols, names, numeric_like), rel=rel))
        except duckdb.Error as e:
            raise DataLoadError(f"Could not parse CSV file ({type(e).__name__}).") from e
    except duckdb.Error as e:
        raise DataLoadError(f"Could not parse CSV file ({type(e).__name__}).") from e

    if encoding:
        notes.append(f"The file is not valid UTF-8; it was read as {encoding}.")
    for (orig, _t), new in zip(cols, names):
        if orig in numeric_like:
            kind = "formatted numbers (symbols/thousand separators)" if numeric_like[orig]["has_symbols"] else "numbers stored as text"
            notes.append(f"Column '{new}' contained {kind} and was converted to numeric; values that could not be parsed became missing.")
    return notes


def excel_to_parquet(src: Path, dest: Path) -> list[str]:
    """Excel is limited to ~1M rows per sheet, so it is parsed in memory (first sheet)."""
    df, notes = load_table(src.read_bytes(), ".xlsx")
    for c in df.columns:
        if df[c].dtype == object:  # mixed Python types can't be written to Parquet
            df[c] = df[c].map(lambda v: v if v is None or isinstance(v, str) or (isinstance(v, float) and np.isnan(v)) else str(v))
    df.to_parquet(dest, index=False, compression="zstd")
    return notes


def row_count(con, parquet: Path) -> int:
    return int(con.execute(f"SELECT count(*) FROM read_parquet({q_str(parquet)})").fetchone()[0])


def read_sample(con, parquet: Path, n: int, seed: int = 42, columns: list[str] | None = None,
                not_null: str | None = None) -> tuple[pd.DataFrame, int]:
    """Deterministic random sample (same seed → same rows), plus the matching population size.

    Uses a hash of each row's position rather than DuckDB's reservoir sampler, which is
    only reproducible single-threaded.
    """
    cols = ", ".join(q_ident(c) for c in columns) if columns else "* EXCLUDE (file_row_number)"
    where = f"WHERE {q_ident(not_null)} IS NOT NULL" if not_null else ""
    src = f"read_parquet({q_str(parquet)}, file_row_number = true)"
    total = int(con.execute(f"SELECT count(*) FROM {src} {where}").fetchone()[0])
    if total <= n:
        sql = f"SELECT {cols} FROM {src} {where} ORDER BY file_row_number"
    else:
        sql = f"SELECT {cols} FROM {src} {where} ORDER BY hash(file_row_number, {int(seed)}) LIMIT {int(n)}"
    return con.execute(sql).df(), total


def _exact_column_stats(con, parquet: Path, schema: list[tuple[str, str]]) -> dict[str, dict]:
    parts = []
    for i, (c, t) in enumerate(schema):
        qc = q_ident(c)
        parts.append(f"count({qc}) AS nn{i}, approx_count_distinct({qc}) AS u{i}")
        if _is_numeric_type(t):
            parts.append(f"min({qc})::DOUBLE AS mn{i}, max({qc})::DOUBLE AS mx{i}, avg({qc})::DOUBLE AS av{i}, stddev_samp({qc})::DOUBLE AS sd{i}")
    df = con.execute(f"SELECT {', '.join(parts)} FROM read_parquet({q_str(parquet)})").df()
    row = df.iloc[0]
    out = {}
    for i, (c, t) in enumerate(schema):
        d = {"non_null": int(row[f"nn{i}"]), "unique": int(row[f"u{i}"])}
        if _is_numeric_type(t):
            d.update(min=row[f"mn{i}"], max=row[f"mx{i}"], mean=row[f"av{i}"], std=row[f"sd{i}"])
        out[c] = d
    return out


def profile_parquet(con, parquet: Path, notes: list[str], progress: Progress,
                    sample_rows: int = PROFILE_SAMPLE_ROWS) -> dict:
    progress("Profiling columns")
    sample, n = read_sample(con, parquet, sample_rows)
    if n < MIN_ROWS:
        raise DataLoadError("The file needs at least two data rows and two columns.")
    sample, extra_notes = coerce_numeric_like(sample)  # only affects Excel-derived text columns, if any
    profile = profile_dataframe(sample, notes + extra_notes)
    profile["sampled"] = None
    if n <= len(sample):
        return profile

    progress("Computing exact counts over all rows")
    schema = [(r[0], r[1]) for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet({q_str(parquet)})").fetchall()]
    exact = _exact_column_stats(con, parquet, schema)
    from ml.data.profiling import _clean  # local import to keep the public surface small

    total_missing = 0
    for col in profile["columns"]:
        e = exact.get(col["name"])
        if not e:
            continue
        missing = n - e["non_null"]
        total_missing += missing
        col["missing"] = missing
        col["missing_pct"] = round(100 * missing / n, 2)
        col["unique"] = e["unique"]
        if e["unique"] <= 1 and "constant" not in col["flags"]:
            col["flags"].append("constant")
        if e["unique"] > 1 and "constant" in col["flags"]:
            col["flags"].remove("constant")
        if col["stats"] and "min" in e:
            col["stats"].update(min=_clean(e["min"]), max=_clean(e["max"]), mean=_clean(e["mean"]), std=_clean(e["std"]))
    profile["n_rows"] = n
    profile["total_missing"] = total_missing
    profile["sampled"] = {"rows": len(sample), "of": n}
    profile["notes"].append(
        f"Large dataset: row counts, missing values, min/max/mean/std are exact over all {n:,} rows; "
        f"distinct counts are approximate (±2%); distributions, quartiles, correlations, flags and the duplicate count "
        f"come from a random sample of {len(sample):,} rows."
    )
    return profile


def ingest(src: Path, ext: str, dest_dir: Path, *, memory_limit: str, temp_dir: Path,
           progress: Progress) -> tuple[dict, list[str]]:
    """Convert src to dest_dir/data.parquet and profile it. Returns (profile, notes)."""
    dest = dest_dir / "data.parquet"
    tmp = dest_dir / "data.parquet.tmp"
    t0 = time.time()
    con = connect(memory_limit, temp_dir)
    try:
        if ext == ".csv":
            notes = csv_to_parquet(src, tmp, con, progress)
        elif ext == ".xlsx":
            progress("Reading Excel workbook")
            notes = excel_to_parquet(src, tmp)
        else:
            raise DataLoadError("Unsupported file type. Upload a .csv or .xlsx file.")
        tmp.replace(dest)
        profile = profile_parquet(con, dest, notes, progress)
        profile["ingest_seconds"] = round(time.time() - t0, 1)
        return profile, notes
    finally:
        con.close()
        tmp.unlink(missing_ok=True)


def preview(con, parquet: Path, page: int, page_size: int) -> pd.DataFrame:
    return con.execute(
        f"SELECT * FROM read_parquet({q_str(parquet)}) LIMIT {int(page_size)} OFFSET {int((page - 1) * page_size)}"
    ).df()

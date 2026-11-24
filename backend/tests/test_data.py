import pandas as pd
import pytest

from ml.data.loading import DataLoadError, load_table
from ml.data.profiling import default_feature_exclusions, leakage_hints, profile_dataframe


def test_load_csv_and_coerce_formatted_numbers(synthetic_df):
    df, notes = load_table(synthetic_df.to_csv(index=False).encode(), ".csv")
    assert pd.api.types.is_numeric_dtype(df["amount_text"])
    assert any("amount_text" in n for n in notes)
    assert df.shape == synthetic_df.shape


def test_load_rejects_bad_inputs():
    with pytest.raises(DataLoadError):
        load_table(b"a,b\n1,2\n", ".json")
    with pytest.raises(DataLoadError):
        load_table(b"\x00\x01\x02binary", ".csv")
    with pytest.raises(DataLoadError):
        load_table(b"not a zip", ".xlsx")
    with pytest.raises(DataLoadError):
        load_table(b"", ".csv")


def test_load_xlsx_roundtrip(tmp_path, synthetic_df):
    p = tmp_path / "x.xlsx"
    synthetic_df.head(20).to_excel(p, index=False)
    df, _ = load_table(p.read_bytes(), ".xlsx")
    assert list(df.columns) == list(synthetic_df.columns)


def test_profile_flags(synthetic_df):
    profile = profile_dataframe(synthetic_df)
    cols = {c["name"]: c for c in profile["columns"]}
    assert "possible_id" in cols["record_id"]["flags"]
    assert cols["region"]["inferred_type"] == "categorical"
    assert cols["score"]["missing"] == 15
    candidates = [c["name"] for c in profile["target_candidates"]]
    assert "target_value" in candidates and "record_id" not in candidates
    excluded = default_feature_exclusions(profile, "target_value")
    assert "record_id" in excluded and "age" not in excluded


def test_leakage_hint_detects_target_copy(synthetic_df):
    df, _ = load_table(synthetic_df.to_csv(index=False).encode(), ".csv")
    hints = leakage_hints(df, "target_value", ["age", "amount_text"])
    assert [h["feature"] for h in hints] == ["amount_text"]

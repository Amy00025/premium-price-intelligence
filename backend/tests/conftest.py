import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

_tmp = tempfile.mkdtemp(prefix="ppi-test-")
os.environ["PPI_DATA_DIR"] = str(Path(_tmp) / "data")
os.environ["PPI_ARTIFACTS_DIR"] = str(Path(_tmp) / "artifacts")
os.environ["PPI_MAX_UPLOAD_MB"] = "1"
os.environ["PPI_CHUNK_MB"] = "0.004"  # ~4 KB chunks so small test files span many chunks


@pytest.fixture(scope="session")
def synthetic_df() -> pd.DataFrame:
    """Synthetic data generated for tests only — not a real dataset."""
    rng = np.random.default_rng(0)
    n = 300
    age = rng.integers(18, 80, n)
    region = rng.choice(["north", "south", "east", "west"], n)
    score = rng.normal(50, 10, n)
    score[rng.choice(n, 15, replace=False)] = np.nan
    target = 200 + 3 * age + np.where(region == "north", 50, 0) + 2 * np.nan_to_num(score, nan=50) + rng.normal(0, 20, n)
    return pd.DataFrame({
        "record_id": np.arange(1, n + 1),
        "age": age,
        "region": region,
        "score": score,
        "amount_text": [f"${v:,.2f}" for v in target],  # formatted numbers → coerced, and a leak!
        "target_value": target,
    })


@pytest.fixture(scope="session")
def synthetic_csv(synthetic_df) -> bytes:
    return synthetic_df.drop(columns=["amount_text"]).to_csv(index=False).encode()

"""Large-file paths: chunked upload, folder import, sampled profiling and sampled training."""

import time

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from ml.data.store import connect, ingest, profile_parquet, read_sample

client = TestClient(app)


def wait_ready(dataset_id: str, timeout: float = 60) -> dict:
    end = time.time() + timeout
    while time.time() < end:
        meta = client.get(f"/api/datasets/{dataset_id}").json()
        if meta["status"] != "processing":
            return meta
        time.sleep(0.2)
    raise AssertionError("dataset never finished processing")


def chunked_upload(name: str, content: bytes, order=None) -> dict:
    s = client.post("/api/uploads", json={"filename": name, "size_bytes": len(content)})
    assert s.status_code == 201, s.text
    s = s.json()
    idx = list(range(s["total_chunks"]))
    for i in (order(idx) if order else idx):
        part = content[i * s["chunk_size"]:(i + 1) * s["chunk_size"]]
        r = client.put(f"/api/uploads/{s['upload_id']}/chunks/{i}", content=part, headers={"Content-Type": "application/octet-stream"})
        assert r.status_code == 200, r.text
    return s


def test_chunked_upload_out_of_order(synthetic_csv):
    s = chunked_upload("policies.csv", synthetic_csv, order=lambda idx: list(reversed(idx)))
    assert s["total_chunks"] > 1
    state = client.get(f"/api/uploads/{s['upload_id']}").json()
    assert state["complete"] is True
    meta = client.post(f"/api/uploads/{s['upload_id']}/complete")
    assert meta.status_code == 202 and meta.json()["status"] == "processing"
    meta = wait_ready(meta.json()["id"])
    assert meta["status"] == "ready" and meta["n_rows"] == 300
    prof = client.get(f"/api/datasets/{meta['id']}/profile").json()
    assert {c["name"] for c in prof["columns"]} >= {"age", "region", "target_value"}
    # source CSV removed after conversion; only parquet + metadata remain
    files = {p.name for p in (get_settings().uploads_dir / meta["id"]).iterdir()}
    assert files == {"meta.json", "profile.json", "data.parquet"}


def test_chunk_validation(synthetic_csv):
    s = client.post("/api/uploads", json={"filename": "x.csv", "size_bytes": len(synthetic_csv)}).json()
    uid = s["upload_id"]
    assert client.put(f"/api/uploads/{uid}/chunks/0", content=b"short").status_code == 422
    assert client.put(f"/api/uploads/{uid}/chunks/{s['total_chunks']}", content=b"x").status_code == 422
    assert client.post(f"/api/uploads/{uid}/complete").status_code == 409
    assert client.delete(f"/api/uploads/{uid}").status_code == 204
    assert client.get(f"/api/uploads/{uid}").status_code == 404
    assert client.post("/api/uploads", json={"filename": "x.exe", "size_bytes": 10}).status_code == 415
    assert client.post("/api/uploads", json={"filename": "x.csv", "size_bytes": 10 * 1024 * 1024}).status_code == 413


def test_folder_import(synthetic_csv):
    src = get_settings().import_dir / "big policies.csv"
    src.write_bytes(synthetic_csv)
    listed = client.get("/api/datasets/importable").json()
    assert any(f["filename"] == "big policies.csv" for f in listed)
    r = client.post("/api/datasets/import", json={"filename": "big policies.csv"})
    assert r.status_code == 202, r.text
    assert wait_ready(r.json()["id"])["status"] == "ready"
    assert src.exists()  # the user's own file is never deleted
    assert client.post("/api/datasets/import", json={"filename": "../secrets.csv"}).status_code == 422
    assert client.post("/api/datasets/import", json={"filename": "missing.csv"}).status_code == 404


def test_failed_processing_is_reported():
    s = chunked_upload("broken.xlsx", b"definitely not a workbook")
    meta = wait_ready(client.post(f"/api/uploads/{s['upload_id']}/complete").json()["id"])
    assert meta["status"] == "failed" and "xlsx" in meta["error"]
    assert client.get(f"/api/datasets/{meta['id']}/profile").status_code == 409


def test_sampled_profile_keeps_exact_counts(tmp_path, synthetic_df):
    synthetic_df.drop(columns=["amount_text"]).to_csv(tmp_path / "d.csv", index=False)
    profile, _ = ingest(tmp_path / "d.csv", ".csv", tmp_path, memory_limit="1GB", temp_dir=tmp_path / "t", progress=lambda s: None)
    con = connect("1GB")
    sampled = profile_parquet(con, tmp_path / "data.parquet", [], lambda s: None, sample_rows=100)
    assert sampled["sampled"] == {"rows": 100, "of": 300}
    score = next(c for c in sampled["columns"] if c["name"] == "score")
    assert score["missing"] == 15  # exact, not from the sample
    assert score["stats"]["max"] == pytest.approx(synthetic_df["score"].max())
    a, n = read_sample(con, tmp_path / "data.parquet", 50, seed=7)
    b, _ = read_sample(con, tmp_path / "data.parquet", 50, seed=7)
    assert n == 300 and a.equals(b) and len(a) == 50


def test_csv_with_late_type_change(tmp_path):
    n = 100_050
    vals = [str(i) for i in range(n)]
    vals[-1] = "n/a"  # text appears after the type sniffer's sample
    pd.DataFrame({"a": vals, "b": np.arange(n)}).to_csv(tmp_path / "late.csv", index=False)
    profile, notes = ingest(tmp_path / "late.csv", ".csv", tmp_path, memory_limit="1GB", temp_dir=tmp_path / "t", progress=lambda s: None)
    a = next(c for c in profile["columns"] if c["name"] == "a")
    assert profile["n_rows"] == n and a["inferred_type"] == "numeric" and a["missing"] == 1
    # Either the sniffer saw the text and the column was converted, or the re-read fallback ran;
    # both must tell the user that unparseable values became missing.
    assert any("inconsistent" in note or ("'a'" in note and "became missing" in note) for note in notes)


def test_training_on_a_sample():
    rng = np.random.default_rng(1)
    n = 3000
    df = pd.DataFrame({"x": rng.normal(size=n), "g": rng.choice(list("abc"), n)})
    df["price"] = 100 + 20 * df["x"] + df["g"].map({"a": 0, "b": 5, "c": 9}) + rng.normal(0, 1, n)
    up = client.post("/api/datasets/upload", files={"file": ("s.csv", df.to_csv(index=False).encode(), "text/csv")})
    assert up.status_code == 201, up.text
    r = client.post("/api/models/train", json={"dataset_id": up.json()["id"], "target": "price", "features": ["x", "g"],
                                              "models": ["decision_tree"], "tune": False, "cv_folds": 3, "max_rows": 1000})
    assert r.status_code == 202, r.text
    for _ in range(200):
        run = client.get(f"/api/models/train/{r.json()['id']}").json()
        if run["status"] in ("completed", "failed"):
            break
        time.sleep(0.2)
    assert run["status"] == "completed", run.get("error")
    res = run["result"]
    assert res["data_rows"] == {"used": 1000, "available": 3000, "cv_rows": 800}
    assert "sample of 1,000 of 3,000" in res["notes"][0]
    too_many = client.post("/api/models/train", json={"dataset_id": up.json()["id"], "target": "price", "features": ["x"], "max_rows": 9_000_000})
    assert too_many.status_code == 422

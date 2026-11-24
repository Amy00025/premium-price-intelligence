import time

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.fixture(scope="module")
def dataset_id(synthetic_csv):
    r = client.post("/api/datasets/upload", files={"file": ("../../etc/evil name.csv", synthetic_csv, "text/csv")})
    assert r.status_code == 201, r.text
    body = r.json()
    assert "/" not in body["name"]
    return body["id"]


@pytest.fixture(scope="module")
def run(dataset_id):
    r = client.post("/api/models/train", json={
        "dataset_id": dataset_id, "target": "target_value", "features": ["age", "region", "score"],
        "tune": False, "cv_folds": 3, "target_unit": "units",
    })
    assert r.status_code == 202, r.text
    run_id = r.json()["id"]
    for _ in range(240):
        s = client.get(f"/api/models/train/{run_id}").json()
        if s["status"] in ("completed", "failed"):
            break
        time.sleep(0.5)
    assert s["status"] == "completed", s.get("error")
    return s


def test_health():
    assert client.get("/api/health").json()["status"] == "ok"


def test_upload_validation():
    r = client.post("/api/datasets/upload", files={"file": ("data.exe", b"MZ", "application/octet-stream")})
    assert r.status_code == 415 and r.json()["error"]["code"] == "unsupported_type"
    r = client.post("/api/datasets/upload", files={"file": ("big.csv", b"a,b\n" + b"1,2\n" * 400_000, "text/csv")})
    assert r.status_code == 413
    r = client.post("/api/datasets/upload", files={"file": ("bad.xlsx", b"nope", "application/octet-stream")})
    assert r.status_code == 422 and "/" not in r.json()["error"]["message"]


def test_preview_profile_and_defaults(dataset_id):
    p = client.get(f"/api/datasets/{dataset_id}/preview?page=2&page_size=10").json()
    assert p["page"] == 2 and len(p["rows"]) == 10 and p["total_rows"] == 300
    prof = client.get(f"/api/datasets/{dataset_id}/profile").json()
    assert prof["n_rows"] == 300
    d = client.get(f"/api/datasets/{dataset_id}/training-defaults", params={"target": "target_value"}).json()
    assert "record_id" in d["excluded"] and "target_value" not in d["suggested_features"]


def test_unknown_and_malformed_ids():
    assert client.get("/api/datasets/../../etc/profile").status_code == 404
    assert client.get("/api/datasets/" + "0" * 32 + "/profile").status_code == 404
    assert client.get("/api/models/train/notanid").status_code == 404


def test_train_validation(dataset_id):
    r = client.post("/api/models/train", json={"dataset_id": dataset_id, "target": "target_value", "features": ["target_value"]})
    assert r.status_code == 422
    r = client.post("/api/models/train", json={"dataset_id": dataset_id, "target": "target_value", "features": ["age"], "models": ["svm"]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"


def test_models_listed_and_predict(run):
    models = client.get("/api/models").json()
    assert {m["model"] for m in models if m["run_id"] == run["id"]} == {"decision_tree", "gradient_boosting", "neural_network"}
    r = client.post("/api/predict", json={"run_id": run["id"], "model": "gradient_boosting",
                                          "inputs": {"age": 40, "region": "north", "score": 55}})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["unit"] == "units" and isinstance(body["prediction"], float) and "not a guaranteed" in body["disclaimer"]


def test_predict_rejects_bad_inputs(run):
    base = {"run_id": run["id"], "model": "decision_tree"}
    r = client.post("/api/predict", json={**base, "inputs": {"age": 40, "region": "north"}})
    assert r.status_code == 422 and r.json()["error"]["details"][0]["field"] == "score"
    r = client.post("/api/predict", json={**base, "inputs": {"age": 40, "region": "mars", "score": 1}})
    assert r.status_code == 422
    r = client.post("/api/predict", json={**base, "inputs": {"age": 40, "region": "north", "score": 1, "target_value": 5}})
    assert r.status_code == 422
    r = client.post("/api/predict", json={**base, "inputs": {"age": 400, "region": "north", "score": 50}})
    assert r.status_code == 200 and r.json()["warnings"]


def test_interrupted_run_is_marked_failed_on_startup(dataset_id):
    from app.services import training as svc
    from app.core.ids import new_id
    rid = new_id()
    svc._write(rid, {"id": rid, "dataset_id": dataset_id, "dataset_name": "x", "status": "running", "stage": "Training",
                     "progress": 0.4, "config": {}, "created_at": "2026-01-01T00:00:00+00:00", "finished_at": None,
                     "error": None, "result": None})
    assert svc.recover_interrupted_runs() >= 1
    r = client.get(f"/api/models/train/{rid}").json()
    assert r["status"] == "failed" and "restarted" in r["error"]


def _wait_status(run_id, statuses, timeout=60):
    end = time.time() + timeout
    while time.time() < end:
        r = client.get(f"/api/models/train/{run_id}").json()
        if r["status"] in statuses:
            return r
        time.sleep(0.2)
    raise AssertionError(f"run never reached {statuses}: {r['status']} / {r['stage']}")


@pytest.fixture(scope="module")
def slow_dataset_id():
    import numpy as np
    import pandas as pd
    rng = np.random.default_rng(3)
    n = 4_000  # stays under the 1 MB test upload cap; the large network keeps the run slow
    df = pd.DataFrame({f"x{i}": rng.normal(size=n).round(4) for i in range(8)})
    df["price"] = df.sum(axis=1) ** 2 + rng.normal(size=n)
    r = client.post("/api/datasets/upload", files={"file": ("slow.csv", df.to_csv(index=False).encode(), "text/csv")})
    assert r.status_code == 201, r.text
    return r.json()["id"]


SLOW = {"target": "price", "features": [f"x{i}" for i in range(8)], "models": ["neural_network"], "tune": True,
        "hyperparameters": {"neural_network": {"hidden_layers": [512, 512, 256], "max_iter": 3000, "alpha": 0.0001, "learning_rate": 0.0001}}}


def test_cancel_running_training(slow_dataset_id):
    from app.core.config import get_settings
    run = client.post("/api/models/train", json={"dataset_id": slow_dataset_id, **SLOW}).json()
    r = _wait_status(run["id"], ("running", "completed", "failed"))
    end = time.time() + 60
    while "Training" not in r["stage"] and r["status"] == "running" and time.time() < end:  # a fit is under way
        time.sleep(0.2)
        r = client.get(f"/api/models/train/{run['id']}").json()
    assert r["status"] == "running", f"run ended before it could be cancelled: {r['status']} {r.get('error')}"
    t = time.time()
    c = client.post(f"/api/models/train/{run['id']}/cancel")
    assert c.status_code == 200 and c.json()["status"] in ("cancelling", "cancelled")
    done = _wait_status(run["id"], ("cancelled", "completed", "failed"), timeout=20)
    assert done["status"] == "cancelled" and time.time() - t < 15
    assert not list((get_settings().runs_dir / run["id"]).glob("*.joblib"))
    assert client.post(f"/api/models/train/{run['id']}/cancel").status_code == 409


def test_cancel_queued_run_and_finished_run(slow_dataset_id, run):
    # With one training worker, a second run waits in the queue behind the first.
    first = client.post("/api/models/train", json={"dataset_id": slow_dataset_id, **SLOW}).json()
    second = client.post("/api/models/train", json={"dataset_id": slow_dataset_id, **SLOW}).json()
    c = client.post(f"/api/models/train/{second['id']}/cancel").json()
    assert c["status"] == "cancelled"  # queued runs cancel instantly
    client.post(f"/api/models/train/{first['id']}/cancel")
    assert _wait_status(first["id"], ("cancelled",), timeout=20)["status"] == "cancelled"
    assert client.get(f"/api/models/train/{second['id']}").json()["status"] == "cancelled"
    assert client.post(f"/api/models/train/{run['id']}/cancel").status_code == 409  # already completed

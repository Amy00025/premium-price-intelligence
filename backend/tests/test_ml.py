import numpy as np
import pytest
from sklearn.model_selection import train_test_split

from ml.evaluation.metrics import regression_metrics
from ml.preprocessing.pipeline import build_preprocessor
from ml.training.trainer import TrainingConfig, TrainingError, train_models

TYPES = {"record_id": "numeric", "age": "numeric", "region": "categorical", "score": "numeric", "target_value": "numeric"}


def test_metrics_known_values():
    m = regression_metrics([1, 2, 3], [1, 2, 5])
    assert m["mae"] == pytest.approx(2 / 3)
    assert m["rmse"] == pytest.approx(np.sqrt(4 / 3))
    assert m["r2"] == pytest.approx(1 - 4 / 2)


def test_preprocessor_fits_on_training_only(synthetic_df):
    X = synthetic_df[["age", "region", "score"]]
    X_train, X_test = train_test_split(X, test_size=0.3, random_state=1)
    pre = build_preprocessor(["age", "score"], ["region"], scale_numeric=True)
    pre.fit(X_train)
    num = pre.named_transformers_["num"]
    assert num.named_steps["impute"].statistics_[1] == pytest.approx(X_train["score"].median())
    assert num.named_steps["scale"].mean_[0] == pytest.approx(X_train["age"].mean())
    out = pre.transform(X_test.assign(region="unseen-category"))  # unseen categories don't crash
    assert out.shape[0] == len(X_test)


def test_train_all_three_models(synthetic_df):
    cfg = TrainingConfig(target="target_value", features=["age", "region", "score"],
                         models=["decision_tree", "gradient_boosting", "neural_network"], tune=False, cv_folds=3)
    meta, pipes = train_models(synthetic_df, cfg, TYPES)
    assert set(pipes) == {"decision_tree", "gradient_boosting", "neural_network"}
    assert meta["split"]["n_train"] + meta["split"]["n_test"] == len(synthetic_df)
    for m in meta["models"].values():
        assert set(m["test_metrics"]) == {"mae", "rmse", "r2"}
        assert m["test_metrics"]["rmse"] < meta["baseline"]["test_metrics"]["rmse"]
    assert meta["best_model"] == min(meta["models"].values(), key=lambda m: m["cv_rmse_mean"])["key"]
    assert "target_value" not in [f["name"] for f in meta["feature_schema"]]


def test_training_is_reproducible(synthetic_df):
    cfg = TrainingConfig(target="target_value", features=["age", "region"], models=["decision_tree"], tune=False, cv_folds=3)
    a, _ = train_models(synthetic_df, cfg, TYPES)
    b, _ = train_models(synthetic_df, cfg, TYPES)
    assert a["models"]["decision_tree"]["test_metrics"] == b["models"]["decision_tree"]["test_metrics"]


def test_tuning_path(synthetic_df):
    cfg = TrainingConfig(target="target_value", features=["age", "region", "score"], models=["decision_tree"], tune=True, cv_folds=3)
    meta, _ = train_models(synthetic_df, cfg, TYPES)
    assert meta["tuning"]["enabled"] is True
    assert "max_depth" in meta["models"]["decision_tree"]["hyperparameters"]


def test_rejects_target_as_feature_and_categorical_target(synthetic_df):
    with pytest.raises(TrainingError):
        train_models(synthetic_df, TrainingConfig(target="age", features=["age"], models=["decision_tree"]), TYPES)
    with pytest.raises(TrainingError):
        train_models(synthetic_df, TrainingConfig(target="region", features=["age"], models=["decision_tree"]), TYPES)

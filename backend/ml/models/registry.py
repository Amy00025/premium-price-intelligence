"""The three required model families, with documented baseline settings and
small, bounded search spaces for optional tuning (no exhaustive grids)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from scipy.stats import loguniform, randint, uniform
from sklearn.compose import TransformedTargetRegressor
from sklearn.ensemble import GradientBoostingRegressor, HistGradientBoostingRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeRegressor

LARGE_DATASET_ROWS = 50_000


@dataclass(frozen=True)
class ModelSpec:
    key: str
    label: str
    needs_scaling: bool
    build: Callable[[dict, int, int, list[str]], Any]  # (params, seed, n_train, categorical) -> estimator
    search_space: Callable[[int], dict]             # n_train -> param distributions (estimator__ prefixed later)
    description: str
    encoding: Callable[[int], str] = lambda n: "onehot"  # n_train -> "onehot" | "ordinal"


def _decision_tree(params: dict, seed: int, n_train: int, categorical: list[str]):
    return DecisionTreeRegressor(
        max_depth=params.get("max_depth", 8),
        min_samples_leaf=params.get("min_samples_leaf", 5),
        random_state=seed,
    )


def _gradient_boosting(params: dict, seed: int, n_train: int, categorical: list[str]):
    if n_train > LARGE_DATASET_ROWS:
        # Histogram-based boosting scales to large tables far better, and splits on categories
        # natively (ordinal-encoded input) instead of needing one-hot columns.
        return HistGradientBoostingRegressor(
            max_iter=params.get("n_estimators", 300),
            learning_rate=params.get("learning_rate", 0.05),
            max_depth=params.get("max_depth", 3) + 3,
            categorical_features=list(categorical) or None,
            random_state=seed,
        )
    return GradientBoostingRegressor(
        n_estimators=params.get("n_estimators", 300),
        learning_rate=params.get("learning_rate", 0.05),
        max_depth=params.get("max_depth", 3),
        subsample=params.get("subsample", 0.8),
        random_state=seed,
    )


def _neural_network(params: dict, seed: int, n_train: int, categorical: list[str]):
    hidden = tuple(params.get("hidden_layers", [64, 32]))
    max_iter = params.get("max_iter", 800)
    if n_train > LARGE_DATASET_ROWS:
        # Each epoch already sees many batches on large data; convergence needs far fewer epochs.
        max_iter = min(max_iter, 200)
    mlp = MLPRegressor(
        hidden_layer_sizes=hidden,
        alpha=params.get("alpha", 1e-3),
        learning_rate_init=params.get("learning_rate", 1e-3),
        max_iter=max_iter,
        early_stopping=n_train >= 200,
        n_iter_no_change=10 if n_train > LARGE_DATASET_ROWS else 20,
        # Bigger mini-batches on large data: far fewer optimiser steps per epoch, better BLAS throughput.
        batch_size=512 if n_train > LARGE_DATASET_ROWS else "auto",
        random_state=seed,
    )
    # Prices are often large; scaling the target makes MLP optimisation stable.
    return TransformedTargetRegressor(regressor=mlp, transformer=StandardScaler())


MODELS: dict[str, ModelSpec] = {
    "decision_tree": ModelSpec(
        key="decision_tree",
        label="Decision Tree",
        needs_scaling=False,
        build=_decision_tree,
        search_space=lambda n: {"max_depth": randint(3, 16), "min_samples_leaf": randint(1, 30)},
        description="A single tree of if/then splits. Highly interpretable; prone to overfitting without depth limits.",
    ),
    "gradient_boosting": ModelSpec(
        key="gradient_boosting",
        label="Gradient Boosting",
        needs_scaling=False,
        build=_gradient_boosting,
        search_space=lambda n: (
            {"learning_rate": loguniform(0.02, 0.2), "max_depth": randint(2, 6), "max_iter": randint(100, 500)}
            if n > LARGE_DATASET_ROWS
            else {"learning_rate": loguniform(0.02, 0.2), "max_depth": randint(2, 6),
                  "n_estimators": randint(100, 500), "subsample": uniform(0.6, 0.4)}
        ),
        description="Many shallow trees added sequentially, each correcting the previous errors. Strong default for tabular data.",
        encoding=lambda n: "ordinal" if n > LARGE_DATASET_ROWS else "onehot",
    ),
    "neural_network": ModelSpec(
        key="neural_network",
        label="Neural Network",
        needs_scaling=True,
        build=_neural_network,
        search_space=lambda n: {"regressor__alpha": loguniform(1e-5, 1e-1),
                                "regressor__learning_rate_init": loguniform(3e-4, 3e-3)},
        description="A feed-forward multilayer perceptron (scikit-learn MLPRegressor) on scaled inputs and a scaled target.",
    ),
}

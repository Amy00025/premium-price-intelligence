"""Preprocessing built with ColumnTransformer so it is fitted on training data only
and saved together with the model as a single pipeline artifact."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, OrdinalEncoder, StandardScaler

PREPROCESSING_VERSION = "1.1.0"
MISSING_CATEGORY = "__missing__"
# One-hot keeps the most frequent categories per feature; rarer ones share an "infrequent" column.
# Bounds the matrix width (a 270k-value column would otherwise become 270k columns) and curbs overfitting.
MAX_ONEHOT_CATEGORIES = 30
# Native categorical support in histogram gradient boosting handles up to 255 bins per feature.
MAX_ORDINAL_CATEGORIES = 255


def to_string_categories(X):
    """Cast categorical values to strings while keeping missing values missing.

    Module-level (not a lambda) so the fitted pipeline can be pickled.
    """
    df = pd.DataFrame(X).copy()
    for c in df.columns:
        mask = df[c].isna()
        df[c] = df[c].astype(object).where(mask, df[c].astype(str))
        df.loc[mask, c] = np.nan
    return df.astype(object)


def build_preprocessor(numeric: list[str], categorical: list[str], scale_numeric: bool,
                       encoding: str = "onehot") -> ColumnTransformer:
    """encoding="onehot": sparse one-hot (capped categories) for trees/MLP.
    encoding="ordinal": integer codes for models with native categorical support; output keeps
    column names so the model can be told which columns are categorical."""
    num_steps = [("impute", SimpleImputer(strategy="median"))]
    if scale_numeric:
        num_steps.append(("scale", StandardScaler()))
    if encoding == "ordinal":
        encoder = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1, encoded_missing_value=-1,
                                 max_categories=MAX_ORDINAL_CATEGORIES)
    else:
        encoder = OneHotEncoder(handle_unknown="infrequent_if_exist", max_categories=MAX_ONEHOT_CATEGORIES, sparse_output=True)
    cat_steps = [
        ("to_str", FunctionTransformer(to_string_categories, feature_names_out="one-to-one")),
        ("impute", SimpleImputer(strategy="constant", fill_value=MISSING_CATEGORY)),
        ("encode", encoder),
    ]
    transformers = []
    if numeric:
        transformers.append(("num", Pipeline(num_steps), numeric))
    if categorical:
        transformers.append(("cat", Pipeline(cat_steps), categorical))
    ct = ColumnTransformer(transformers, remainder="drop", verbose_feature_names_out=False,
                           sparse_threshold=0.0 if encoding == "ordinal" else 0.3)
    if encoding == "ordinal":
        ct.set_output(transform="pandas")
    return ct


def split_feature_types(df: pd.DataFrame, features: list[str], profile_types: dict[str, str]) -> tuple[list[str], list[str]]:
    """Numeric features are scaled/imputed; booleans and categories are one-hot encoded."""
    numeric, categorical = [], []
    for f in features:
        t = profile_types.get(f)
        if t == "numeric" and pd.api.types.is_numeric_dtype(df[f]):
            numeric.append(f)
        else:
            categorical.append(f)
    return numeric, categorical

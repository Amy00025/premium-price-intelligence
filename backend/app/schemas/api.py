from __future__ import annotations

from typing import Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator

ModelKey = Literal["decision_tree", "gradient_boosting", "neural_network"]


class DecisionTreeParams(BaseModel):
    model_config = ConfigDict(extra="forbid")
    max_depth: Optional[int] = Field(8, ge=1, le=50)
    min_samples_leaf: int = Field(5, ge=1, le=500)


class GradientBoostingParams(BaseModel):
    model_config = ConfigDict(extra="forbid")
    n_estimators: int = Field(300, ge=10, le=3000)
    learning_rate: float = Field(0.05, gt=0, le=1)
    max_depth: int = Field(3, ge=1, le=12)
    subsample: float = Field(0.8, gt=0, le=1)


class NeuralNetworkParams(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hidden_layers: list[int] = Field(default_factory=lambda: [64, 32], min_length=1, max_length=5)
    alpha: float = Field(1e-3, ge=0, le=10)
    learning_rate: float = Field(1e-3, gt=0, le=1)
    max_iter: int = Field(800, ge=50, le=5000)

    @field_validator("hidden_layers")
    @classmethod
    def _sizes(cls, v: list[int]) -> list[int]:
        if any(n < 1 or n > 1024 for n in v):
            raise ValueError("Each layer must have between 1 and 1024 units.")
        return v


class Hyperparameters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision_tree: DecisionTreeParams = Field(default_factory=DecisionTreeParams)
    gradient_boosting: GradientBoostingParams = Field(default_factory=GradientBoostingParams)
    neural_network: NeuralNetworkParams = Field(default_factory=NeuralNetworkParams)


class TrainRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dataset_id: str
    target: str = Field(min_length=1)
    features: list[str] = Field(min_length=1)
    models: list[ModelKey] = Field(default_factory=lambda: ["decision_tree", "gradient_boosting", "neural_network"], min_length=1)
    test_size: float = Field(0.2, ge=0.1, le=0.5)
    random_state: int = Field(42, ge=0, le=2**31 - 1)
    cv_folds: int = Field(5, ge=2, le=10)
    tune: bool = True
    target_unit: Optional[str] = Field(None, max_length=20)
    max_rows: int = Field(250_000, ge=1_000, le=10_000_000, description="Rows sampled for training (server cap applies)")
    hyperparameters: Hyperparameters = Field(default_factory=Hyperparameters)

    @field_validator("features")
    @classmethod
    def _unique(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("Features must be unique.")
        return v

    @field_validator("models")
    @classmethod
    def _unique_models(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    run_id: str
    model: ModelKey
    inputs: dict[str, Union[float, int, str, bool, None]]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    version: str


class DatasetMeta(BaseModel):
    id: str
    name: str
    format: str
    size_bytes: int
    uploaded_at: str
    status: Literal["processing", "ready", "failed"]
    stage: str
    error: Optional[str] = None
    source: Literal["upload", "import"]
    n_rows: Optional[int] = None
    n_columns: Optional[int] = None
    sampled: Optional[dict[str, int]] = None


class UploadSessionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename: str = Field(min_length=1, max_length=255)
    size_bytes: int = Field(gt=0)


class UploadSession(BaseModel):
    upload_id: str
    filename: str
    size_bytes: int
    chunk_size: int
    total_chunks: int
    received_chunks: list[int]
    complete: bool


class ImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename: str = Field(min_length=1, max_length=255)


class ImportableFile(BaseModel):
    filename: str
    size_bytes: int
    modified_at: str


class UploadResponse(DatasetMeta):
    profile: dict[str, Any]


class TrainingDefaults(BaseModel):
    target: str
    suggested_features: list[str]
    excluded: dict[str, str]

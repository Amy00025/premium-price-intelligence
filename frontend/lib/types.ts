// Mirrors backend responses (backend/app/api/routes.py). Keep in sync.
export type ModelKey = "decision_tree" | "gradient_boosting" | "neural_network";
export type InferredType = "numeric" | "boolean" | "categorical" | "datetime" | "text";

export interface Bin { start: number; end: number; count: number }

export interface ColumnProfile {
  name: string;
  dtype: string;
  inferred_type: InferredType;
  missing: number;
  missing_pct: number;
  unique: number;
  flags: string[];
  stats: null | { mean: number | null; std: number | null; min: number | null; q25: number | null; median: number | null; q75: number | null; max: number | null; skew: number | null; is_integer: boolean };
  top_values: null | { value: string; count: number }[];
  histogram: null | Bin[];
}

export interface DatasetProfile {
  n_rows: number;
  n_columns: number;
  duplicate_rows: number;
  total_missing: number;
  columns: ColumnProfile[];
  target_candidates: { name: string; name_hint: string | null; unique: number }[];
  correlations: null | { columns: string[]; values: (number | null)[][]; truncated: boolean };
  notes: string[];
  sampled?: { rows: number; of: number } | null;
}

export interface DatasetMeta {
  id: string; name: string; format: string; size_bytes: number; uploaded_at: string;
  status: "processing" | "ready" | "failed"; stage: string; error: string | null; source: "upload" | "import";
  n_rows: number | null; n_columns: number | null; sampled: { rows: number; of: number } | null;
}

export interface UploadSession {
  upload_id: string; filename: string; size_bytes: number; chunk_size: number; total_chunks: number;
  received_chunks: number[]; complete: boolean;
}

export interface ImportableFile { filename: string; size_bytes: number; modified_at: string }

export interface Limits { max_upload_bytes: number; max_excel_bytes: number; chunk_size: number; default_train_rows: number; max_train_rows: number }

export interface Preview {
  page: number; page_size: number; total_rows: number; total_pages: number; columns: string[]; rows: Record<string, unknown>[];
}

export interface TrainingDefaults { target: string; suggested_features: string[]; excluded: Record<string, string> }

export interface Metrics { mae: number; rmse: number; r2: number | null }

export interface ModelResult {
  key: ModelKey; label: string; estimator: string; hyperparameters: Record<string, unknown>; tuned: boolean;
  test_metrics: Metrics; train_metrics: Metrics; cv_rmse_mean: number; cv_rmse_std: number; cv_folds: number; fit_seconds: number;
  predictions: { actual: number; predicted: number; residual: number }[];
  residual_histogram: Bin[];
  permutation_importance: { feature: string; importance: number; std: number }[];
  native_importance: { feature: string; importance: number }[] | null;
  warnings: string[];
}

export type FeatureSchema =
  | { name: string; type: "numeric"; required: boolean; min: number; max: number; median: number; is_integer: boolean }
  | { name: string; type: "categorical"; required: boolean; categories: string[] };

export interface TrainingResult {
  target: string; target_unit: string | null; features: string[]; numeric_features: string[]; categorical_features: string[];
  feature_schema: FeatureSchema[];
  split: { test_size: number; random_state: number; n_train: number; n_test: number; n_total: number };
  data_rows?: { used: number; available: number; cv_rows: number };
  cv_folds: number; tuning: { enabled: boolean; iterations: number };
  preprocessing_version: string; sklearn_version: string;
  baseline: { description: string; train_mean: number; test_metrics: Metrics };
  target_summary: { mean: number; std: number; min: number; max: number };
  models: Partial<Record<ModelKey, ModelResult>>;
  best_model: ModelKey; best_model_reason: string;
  notes: string[]; warnings: string[]; trained_at: string; duration_seconds: number;
}

export interface TrainingRun {
  id: string; dataset_id: string; dataset_name: string;
  status: "queued" | "running" | "cancelling" | "completed" | "failed" | "cancelled";
  stage: string; progress: number; config: Record<string, unknown>;
  created_at: string; finished_at: string | null; error: string | null;
  result: TrainingResult | null;
}

export interface RunSummary extends Omit<TrainingRun, "result"> {
  result_summary?: {
    target: string; target_unit: string | null; best_model: ModelKey; n_features: number;
    split: TrainingResult["split"]; baseline: Metrics; trained_at: string;
    models: Partial<Record<ModelKey, { label: string; test_metrics: Metrics; cv_rmse_mean: number }>>;
  };
}

export interface TrainedModel {
  run_id: string; model: ModelKey; label: string; dataset_name: string; target: string; target_unit: string | null;
  test_metrics: Metrics; is_best: boolean; trained_at: string; feature_schema: FeatureSchema[];
}

export interface PredictionResponse {
  run_id: string; model: ModelKey; model_label: string; target: string; unit: string | null;
  prediction: number; test_mae: number; test_rmse: number; warnings: string[]; disclaimer: string;
}

export interface TrainRequest {
  dataset_id: string; target: string; features: string[]; models: ModelKey[];
  test_size: number; random_state: number; cv_folds: number; tune: boolean; target_unit: string | null; max_rows: number;
  hyperparameters: {
    decision_tree: { max_depth: number | null; min_samples_leaf: number };
    gradient_boosting: { n_estimators: number; learning_rate: number; max_depth: number; subsample: number };
    neural_network: { hidden_layers: number[]; alpha: number; learning_rate: number; max_iter: number };
  };
}

# Premium Price Intelligence

![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![scikit-learn 1.5](https://img.shields.io/badge/scikit--learn-1.5-F7931E?logo=scikitlearn&logoColor=white)
![DuckDB 1.1](https://img.shields.io/badge/DuckDB-1.1-FFF000?logo=duckdb&logoColor=black)
![Tests: 28 passing](https://img.shields.io/badge/tests-28%20passing-2ea44f)
![Team Delta Y](https://img.shields.io/badge/Team-Delta%20Y-8C1D40)

A web app for exploring a tabular dataset, training **Decision Tree**, **Gradient Boosting** and **Neural Network** regressors on one shared, reproducible split, comparing them on held-out data, and predicting a premium price with the exact fitted pipeline.

The app ships with **no data and no sample metrics**. Everything shown comes from the dataset you upload and the training runs you start.

> The colour palette is inspired by Arizona State University (maroon `#8C1D40`, gold `#FFC627`). The app is not affiliated with or endorsed by ASU, and it uses no ASU logos.

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 3, Framer Motion, Recharts |
| Backend | FastAPI, Pydantic v2, pandas, NumPy, scikit-learn 1.5, joblib |
| Large data | DuckDB + Parquet (PyArrow): out-of-core CSV conversion and profiling, deterministic sampling for training |
| Storage | Local filesystem (`data/` for datasets, `artifacts/` for pipelines + run metadata). No database is needed yet. |

The neural network is scikit-learn's `MLPRegressor`, wrapped so the target is standardised during training. It was chosen over TensorFlow because it's lighter, more portable, and well suited to tabular data of this size.

## Run everything with one command

```bash
./start.sh            # backend + website + password-protected public link
./start.sh --local    # without the public link
./start.sh --build    # rebuild the website first (after code changes)
./stop.sh             # stop everything start.sh started
```

`start.sh` sets up the Python environment and npm packages on first run, then starts the backend (127.0.0.1:8001) and the website (port 3100). If `SITE_PASSWORD` is set in `frontend/.env.local` and `cloudflared` is installed, it also opens a Cloudflare quick tunnel. It then prints the local, same-Wi-Fi and public links plus the login. It refuses to create a public link without a password. While sharing, it keeps the Mac from idle-sleeping (closing the lid still sleeps it). Logs are in `.run/`. The public link changes on every run.

## Quick start

Prerequisites: Python 3.12, Node 20+ (tested with Node 24).

```bash
# 1. Backend
cd backend
python3.12 -m venv .venv            # or: uv venv .venv --python 3.12
source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
# → API docs at http://localhost:8000/docs

# 2. Frontend (new terminal)
cd frontend
npm install
cp .env.example .env.local          # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev                          # → http://localhost:3000
```

If port 3000 is taken, run `npm run dev -- -p 3100` and add that origin to the backend's allowed list: `PPI_CORS_ORIGINS=http://localhost:3000,http://localhost:3100`.

## Sharing on your local network

The browser only ever talks to the Next.js server. Next.js forwards `/api/*` to the backend (`BACKEND_URL`, default `http://127.0.0.1:8001`), so the backend never needs to be exposed. To let teammates on the same network open the app:

```bash
cd frontend && npm run build && npx next start -H 0.0.0.0 -p 3100
# teammates open http://<your-computer's-LAN-IP>:3100
```

By default there is **no login**: anyone who can reach that address can see, upload, train and delete. To require one, set `SITE_USER` and `SITE_PASSWORD` in `frontend/.env.local` and rebuild. Visitors then get a sign-in page (`/login`); sessions last 7 days, and changing the password signs everyone out.

## Environment variables

See [`.env.example`](.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `PPI_DATA_DIR` | `data` | Uploaded datasets (relative paths resolve from the project root) |
| `PPI_ARTIFACTS_DIR` | `artifacts` | Trained pipelines (`*.joblib`) and `run.json` metadata |
| `PPI_MAX_UPLOAD_MB` | `5120` | Max CSV size for chunked upload / folder import (5 GB) |
| `PPI_MAX_EXCEL_MB` | `200` | Max Excel size (parsed in memory) |
| `PPI_MAX_DIRECT_UPLOAD_MB` | `100` | Max size for the single-request `/api/datasets/upload` endpoint |
| `PPI_CHUNK_MB` | `8` | Chunk size for chunked uploads |
| `PPI_DUCKDB_MEMORY` | `4GB` | DuckDB memory cap (spills to `data/tmp/` beyond this) |
| `PPI_DEFAULT_TRAIN_ROWS` / `PPI_MAX_TRAIN_ROWS` | `250000` / `2000000` | Default and maximum rows sampled for training |
| `PPI_CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed origins. Never `*` in production |
| `PPI_MAX_TRAINING_WORKERS` | `1` | Concurrent background training jobs |
| `PPI_TRAINING_JOBS` | CPU cores − 1 | Parallel workers inside one training run |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Frontend → backend base URL |

## Large datasets (up to 5 GB)

There are two ways to load a big file:

1. **Browser upload.** Drop the file on the Dataset Explorer. It's sent in 8 MB chunks (three in parallel, each retried on failure) with progress, speed and ETA. If the connection drops or the tab closes, select the same file again and only the missing chunks are sent.
2. **Import from folder.** This is the fastest way for files already on the server machine. Copy the file into `data/import/`, then click **Import** in the Dataset Explorer. Nothing is uploaded, and your original file is never modified or deleted.

Either way, the CSV is streamed by DuckDB into a compressed Parquet file (`data/uploads/<id>/data.parquet`) without being loaded into memory, and the uploaded copy of the CSV is then deleted. Profiling works like this on large files:
- Row counts, missing values and min/max/mean/std are **exact** over all rows.
- Distinct counts are approximate (about ±2%).
- Distributions, quartiles, correlations, flags and duplicates come from a reproducible 200,000-row random sample.

The page states which figures are sampled.

**Training** reads a reproducible random sample of the needed columns: 250,000 rows by default, adjustable per run up to 2,000,000 (`PPI_MAX_TRAIN_ROWS`). For training sets over 20,000 rows, cross-validation and tuning use 3 folds on a 20,000-row subset, and each final model is then fitted on the full training split. Every run records how many rows were used, and the comparison page shows it.

Measured on a 16 GB M-series Mac with a synthetic 5.04 GB, 100-million-row CSV:

| Step | Time | Notes |
|---|---|---|
| Folder import → ready (convert + profile) | 47 s | Backend stayed at ~160 MB RSS afterwards; Parquet 1.1 GB |
| Load 250k-row training sample | 12 s | |
| Train all 3 models with tuning (250k-row sample, 7 features) | 16–23 s | Was 26 min before the speed work; identical accuracy |

Excel files are parsed in memory, so they're capped at 200 MB (`PPI_MAX_EXCEL_MB`). Save larger spreadsheets as CSV.

## Using the app

1. **Dataset Explorer**: upload a `.csv` or `.xlsx` file. You get row and column counts, inferred types, missing values, duplicates, distributions, correlations, and a paginated preview. Identifiers, dates, constant columns, free text and high-cardinality columns are flagged.
2. **Model Training**: confirm the **target** (it must be numeric with at least 10 distinct values) and optionally its unit or currency. Then review the suggested features (each default exclusion shows its reason) and pick the models and settings. Training runs in the background with live progress. **Cancel training** stops a run within seconds: it asks for confirmation, then kills the run's process and all its parallel workers. Partial models are discarded.
3. **Model Comparison**: shows test-set MAE, RMSE and R² next to a predict-the-mean baseline, CV RMSE, actual-vs-predicted, residual plots, and permutation and tree importance. The recommended model is the one with the lowest **cross-validated** RMSE on the training split, so the test set is never used to choose a model.
4. **Price Prediction**: the form is generated from the trained feature schema. Step-by-step instructions are in **[docs/prediction-guide.md](docs/prediction-guide.md)**. Every field is required, categories are restricted to those seen in training, and out-of-range numbers trigger an extrapolation warning.

## Training speed

- CV, tuning and permutation-importance fits run in parallel. `PPI_TRAINING_JOBS` defaults to all cores but one.
- On training sets over 20k rows, CV and tuning use 3 folds on a 20k-row subset, and the final model is fitted on the full training split.
- Sparse, capped one-hot encoding keeps high-cardinality columns (e.g. free-text locations) from exploding into hundreds of thousands of dense columns. Large-data gradient boosting skips one-hot entirely.
- The neural network uses larger mini-batches and fewer maximum epochs on large data, with early stopping throughout.
- For the quickest runs, untick **Light tuning** on the training page.

## ML design guarantees

- One train/test split (default 80/20, seed 42) is shared by all models in a run.
- Preprocessing (`ColumnTransformer`: median imputation, explicit "missing" category, scaling for the NN only, and categorical encoding) lives **inside** each `Pipeline`. It is therefore fitted on training data only, including inside every CV fold. Categorical encoding is sparse one-hot capped at each feature's 30 most frequent categories, with the rest grouped as "infrequent". Gradient boosting on large data uses ordinal codes with native categorical splits instead.
- Optional light tuning is an 8-candidate `RandomizedSearchCV` per model on the training split. There are no exhaustive grids.
- Automatic warnings cover:
  - near-perfect R² (possible leakage)
  - features with |r| ≥ 0.98 to the target
  - train/test R² gaps (overfitting)
  - non-convergence
  - not beating the baseline
  - small datasets, especially for the neural network
- Saved per run: target, unit, features, feature schema, preprocessing version, scikit-learn version, hyperparameters, split seed and sizes, CV folds, metrics, baseline, timestamps.
- Only pipelines the server wrote itself are ever loaded. Users can't upload model files.

## API

Interactive docs: `http://localhost:8000/docs`. Errors always look like `{"error": {"code", "message", "details"}}` and never include stack traces or server paths.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Service health |
| GET | `/api/models/catalog` | The three model families |
| POST | `/api/datasets/upload` | Single-request upload for small files (multipart `file`, ≤100 MB) |
| POST | `/api/uploads` | Start a chunked upload `{filename, size_bytes}` |
| PUT | `/api/uploads/{id}/chunks/{i}` | Send chunk *i* (raw bytes) |
| GET / DELETE | `/api/uploads/{id}` | Received chunks (for resuming) / cancel |
| POST | `/api/uploads/{id}/complete` | Assemble and start processing (202; poll the dataset) |
| GET | `/api/datasets/importable` | Files in `data/import/` |
| POST | `/api/datasets/import` | Process a file from `data/import/` (202) |
| GET | `/api/limits` | Upload and training-size limits |
| GET | `/api/datasets` | List datasets |
| GET / DELETE | `/api/datasets/{id}` | Dataset metadata / delete |
| GET | `/api/datasets/{id}/preview?page=&page_size=` | Paginated rows |
| GET | `/api/datasets/{id}/profile` | Schema and quality profile |
| GET | `/api/datasets/{id}/training-defaults?target=` | Suggested features + exclusion reasons |
| POST | `/api/models/train` | Start a background training run (202) |
| GET | `/api/models/train/{run_id}` | Run status, progress and full results |
| POST | `/api/models/train/{run_id}/cancel` | Stop a queued or running run immediately (partial models are discarded) |
| GET | `/api/models/runs` | Run summaries |
| GET | `/api/models` | Trained models available for prediction |
| POST | `/api/predict` | `{run_id, model, inputs}` → estimate |

## Development

```bash
# Backend
cd backend && source .venv/bin/activate
pytest                       # 25 tests: loading, profiling, preprocessing, training, metrics, API, prediction, chunked upload, import, sampling
ruff check --line-length 130 app ml tests

# Frontend
cd frontend
npm run typecheck && npm run lint && npm run build
```

### Project layout

```
backend/
  app/        FastAPI app: api/routes.py, core/ (config, errors, ids), schemas/, services/ (datasets, training, prediction)
  ml/         data/ (loading, profiling), preprocessing/, models/registry.py, evaluation/metrics.py, training/trainer.py
  tests/
frontend/
  app/        page.tsx (landing) + (workspace)/{dashboard,datasets,training,compare,predict,about}
  components/ AppShell, ui primitives, motion helpers, Hero3D
  features/   charts
  lib/        typed API client, types, formatting, workspace state
data/, artifacts/   runtime storage (git-ignored)
```

## Known limitations

- Single-server design on the local filesystem. Each training run executes in its own child process, which is what makes instant cancellation possible. That process exits if the server stops, and ingestion runs in a server thread, so a restart interrupts both. On startup, such runs and datasets are marked "Interrupted" and must be started again. For multi-user or production use, add a job queue and PostgreSQL.
- Date/time columns are excluded by default. A time-based split and engineered date features aren't automated.
- Excel support reads the first sheet of `.xlsx` files only. Legacy `.xls` isn't supported.
- Models are trained on a sample of large datasets (scikit-learn needs the training data in memory). With a few hundred thousand rows, extra rows usually change metrics very little. Raise `max_rows` if you want to check.
- The CSV parser auto-detects the delimiter, header and types. If a column's type changes partway through a huge file, the whole file is re-read as text and numeric columns are re-detected. Any values that can't be parsed become missing, and the app says so.
- Metrics from a single split can vary, so compare the CV ± std against the gaps between models.
- On Apple Silicon with numpy 2.0, the Accelerate BLAS emits spurious `matmul` RuntimeWarnings during MLP training. These are filtered narrowly, and genuine divergence is still caught by a non-finite-prediction check.
- No authentication. Run it locally or behind your own access control.

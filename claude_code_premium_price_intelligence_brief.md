# Claude Code Project Brief: Premium Price Prediction Platform

## Your role

Act as a senior full-stack engineer, machine-learning engineer, and
product designer. Build a polished, production-minded web application
for a machine-learning project that predicts a target **premium price**
from a dataset supplied by the user.

The project must combine: - A futuristic, premium visual experience - An
ASU-inspired color identity - A real end-to-end machine-learning
workflow - Clear model evaluation and explainable results - A
maintainable, well-documented codebase

Do not invent dataset columns, target definitions, model results, or
business claims. The user will provide the dataset. Inspect it first and
determine its schema before implementing data-specific preprocessing or
prediction forms.

------------------------------------------------------------------------

## 1. Product vision

**Working product name:** Premium Price Intelligence\
**Purpose:** Explore historical data, train and compare three
machine-learning models, and predict premium prices from user-provided
input.

The three required model families are:

1.  Decision Tree
2.  Gradient Boosting
3.  Neural Network

The application should let a user: - Explore the uploaded dataset -
Understand data quality and feature distributions - Configure and run
model training - Compare model performance on a held-out test set - View
actual-versus-predicted results and useful diagnostics - Enter valid
feature values and request a prediction - Understand which model was
selected and why

Treat "premium" as an unresolved target label until the dataset confirms
what it represents. Do not assume it means premium gasoline, products,
property, or another category. Ask the user only if the dataset does not
clarify it.

## 2. Visual identity and design system

Create a futuristic, refined interface inspired by Arizona State
University's signature colors. Use this palette:

-   ASU Maroon: `#8C1D40`
-   ASU Gold: `#FFC627`
-   White: `#FFFFFF`
-   Near-black: `#191919`
-   Supporting neutrals: cool gray surfaces and accessible muted text

Use maroon and gold as the brand accents. The interface must remain
readable and not become visually noisy.

### Art direction

-   Cinematic, dark landing page with a restrained glowing maroon/gold
    3D focal element.
-   Main analytics workspace should be predominantly white or very light
    neutral for readability.
-   Use dark surfaces selectively for model-status panels, hero
    sections, and visual contrast.
-   Use glass-like translucent panels sparingly, with clear borders and
    sufficient contrast.
-   Use subtle gradients, soft shadows, layered depth, and polished
    typography.
-   Avoid generic template appearance, excessive neon, excessive blur,
    and distracting animations.
-   Do not use ASU logos or imply official university endorsement unless
    the user supplies authorized assets and permission. "ASU-inspired"
    refers to the color palette only.

### Motion and interaction

Use purposeful, smooth motion: - Page and route transitions - Staggered
entrance for hero content and dashboard cards - Gentle 3D tilt or
elevation on selected cards - Animated KPI counters when values load -
Smooth chart entrance and data updates - Clear loading/progress states
during training and prediction - Hover/focus states for buttons,
navigation, cards, and chart controls - A restrained particle or
abstract 3D effect on the landing page only

Respect `prefers-reduced-motion`. Provide a static or simplified
alternative when reduced motion is enabled. Avoid motion that blocks
reading, causes layout shifts, or reduces accessibility.

## 3. Recommended technology

Prefer this stack unless the existing repository already has a sound
equivalent:

### Frontend

-   Next.js with React and TypeScript
-   Tailwind CSS
-   Framer Motion for UI transitions and micro-interactions
-   React Three Fiber / Three.js only for a small, purposeful 3D hero
    visual
-   Recharts or Plotly for charts

### Backend and machine learning

-   Python with FastAPI
-   Pandas and NumPy for data processing
-   Scikit-learn for Decision Tree and Gradient Boosting
-   TensorFlow/Keras or a suitable Scikit-learn MLP implementation for
    the Neural Network; choose based on dataset size and environment
-   Joblib for serializing compatible preprocessing pipelines and models

### Persistence

Start simply. Store uploaded datasets and model artifacts safely on the
server during development. Add PostgreSQL only if persistent users,
datasets, training runs, or deployment requirements justify it. Do not
add infrastructure without a clear need.

Use pinned, compatible dependencies and provide environment-variable
examples. Never commit secrets, credentials, or real user data.

## 4. Application structure and pages

Build the following user experience.

### A. Landing page

-   Product name and concise value proposition
-   Cinematic maroon/black/gold hero treatment
-   Subtle 3D visual or abstract data visualization
-   Primary action: "Explore Dashboard"
-   Secondary action: "How It Works"
-   Short explanation of the three model families
-   Responsive layout and accessible navigation

### B. Dashboard

Show real values derived from the loaded dataset or completed training
runs: - Dataset status and row/column count - Target variable, once
identified - Training-run status - Best-performing model, only after
valid evaluation - MAE, RMSE, and R², only when computed - A historical
target distribution or trend chart when the data supports it

Never display fabricated sample metrics as if they were real. If no
dataset or model is available, show a useful empty state with an upload
or setup action.

### C. Dataset Explorer

-   Upload CSV and Excel files
-   Display a preview with pagination
-   Show column names, inferred types, missing-value counts, and basic
    descriptive statistics
-   Show target and feature selection only after schema inspection
-   Visualize distributions and correlations where appropriate
-   Report parsing errors clearly
-   Validate file size and accepted formats
-   Do not expose raw server file paths or sensitive exception details

### D. Model Training

-   Allow training the three required model families
-   Use a reproducible train/test split and fixed random seed by default
-   Prevent target leakage
-   Fit preprocessing only on the training split using pipelines
-   Handle numeric and categorical features appropriately
-   Make scaling conditional on model requirements; neural networks
    generally need scaling
-   Handle missing values deliberately
-   Use cross-validation where practical and appropriate for the dataset
    size
-   Provide training status, progress feedback, validation errors, and
    completion summaries
-   Keep training operations off the frontend request thread when they
    may take significant time

### E. Model Comparison

Compare models using: - MAE - RMSE - R²

Explain metrics in plain language. Lower MAE and RMSE are better; higher
R² is generally better, but explain limitations and do not treat R²
alone as proof of model quality.

Include: - A clear comparison table - Metric charts -
Actual-versus-predicted plot - Residual plot or residual distribution
where useful - Model-specific feature importance when supported - A
clear indication that metrics are from held-out test data

Do not compare models trained or evaluated on different data splits
without explaining the difference. Use a common split for fair
comparison.

### F. Price Prediction

-   Generate the input form from the selected model's actual feature
    schema
-   Validate types, allowed categories, and required fields
-   Use the exact preprocessing pipeline fitted during training
-   Let the user select a trained model
-   Show the predicted price with its unit/currency only when
    established by the dataset or user
-   Display a clear note that this is a model estimate, not a guaranteed
    price
-   Never accept the target variable as an input feature
-   Do not silently fill missing required fields with arbitrary values

### G. About / Methodology

Explain the data workflow, model families, evaluation metrics,
limitations, and reproducibility.

## 5. Machine-learning requirements

Build a clean, reusable ML pipeline.

### Data inspection

When the dataset is supplied: 1. Inspect file type, dimensions, column
names, data types, sample rows, missing values, duplicates, and target
candidates. 2. Ask the user to confirm the target if it is not
unambiguous. 3. Identify possible date, ID, leakage, and
high-cardinality columns. 4. Determine whether the task is regression.
This project is expected to predict a numeric price, but verify this
from the data. 5. Report the findings before making irreversible
assumptions.

### Preprocessing

-   Separate features and target.
-   Exclude identifiers and leakage features when justified; explain
    exclusions.
-   Use `ColumnTransformer` and `Pipeline` where appropriate.
-   Impute missing numeric and categorical values using training-only
    fitted transformers.
-   One-hot encode categorical features where appropriate, handling
    unseen categories safely.
-   Scale numeric features for neural networks and other models that
    benefit from scaling.
-   Preserve a reproducible preprocessing/model artifact as one pipeline
    whenever possible.

### Models

Implement sensible, documented baselines for: -
`DecisionTreeRegressor` - `GradientBoostingRegressor` or another
justified gradient-boosting implementation available in the
environment - A feed-forward neural network for regression

Use validation or cross-validation for tuning when dataset size permits.
Avoid expensive exhaustive searches by default. Expose important
hyperparameters in a simple, understandable configuration. Set seeds
where supported.

### Evaluation and reliability

-   Use a held-out test set that is not used for tuning.
-   Report MAE, RMSE, and R².
-   Check for target leakage and suspiciously perfect metrics.
-   Compare against a simple baseline such as predicting the
    training-set target mean.
-   Include residual diagnostics.
-   Handle small datasets honestly; warn when there is insufficient data
    for reliable neural-network training or validation.
-   Do not promise accuracy or future-market certainty.
-   Save model metadata: target, feature list, preprocessing version,
    model configuration, split seed, evaluation metrics, and training
    timestamp.

## 6. API design

Create documented FastAPI endpoints similar to these, adjusting names to
the implementation:

-   `GET /api/health` --- service health
-   `POST /api/datasets/upload` --- upload and inspect a dataset
-   `GET /api/datasets/{dataset_id}/preview` --- paginated preview
-   `GET /api/datasets/{dataset_id}/profile` --- schema and quality
    profile
-   `POST /api/models/train` --- start a training run
-   `GET /api/models/train/{run_id}` --- retrieve training
    status/results
-   `GET /api/models` --- list available trained models
-   `POST /api/predict` --- predict using a selected trained model

Validate all request bodies with typed schemas. Return consistent error
responses. Add CORS configuration for the frontend origin, not
unrestricted wildcard access in production. Document endpoints with
FastAPI's OpenAPI/Swagger support.

## 7. Suggested project organization

Use a clear monorepo structure, for example:

``` text
premium-price-intelligence/
├── frontend/
│   ├── app/
│   ├── components/
│   ├── features/
│   ├── lib/
│   ├── public/
│   └── styles/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── main.py
│   ├── ml/
│   │   ├── data/
│   │   ├── preprocessing/
│   │   ├── models/
│   │   ├── evaluation/
│   │   └── training/
│   ├── tests/
│   └── requirements.txt
├── data/
│   └── .gitkeep
├── artifacts/
│   └── .gitkeep
├── docs/
├── .env.example
├── .gitignore
└── README.md
```

Adapt this to the repository rather than blindly overwriting an existing
project.

## 8. Quality, accessibility, and security

-   Responsive design for desktop, tablet, and mobile.
-   Semantic HTML, keyboard navigation, visible focus states, and
    accessible labels.
-   Sufficient color contrast, especially gold text on white and maroon
    text on dark surfaces.
-   Reduced-motion support.
-   Validate and constrain uploads; do not trust filenames or file
    contents.
-   Keep uploaded data outside public static directories.
-   Avoid executing uploaded files or accepting arbitrary serialized
    model files from users.
-   Do not expose stack traces, local paths, or secrets in API
    responses.
-   Add tests for preprocessing, training, metrics, API validation, and
    prediction.
-   Add frontend loading, error, empty, and success states.
-   Include clear setup and run instructions.

## 9. Development workflow for Claude Code

Work in deliberate stages. Do not attempt to build everything in one
unverified pass.

### Stage 1 --- Inspect the repository and dataset

-   Inspect the existing files and tooling.
-   If a dataset is present, profile it.
-   If no dataset is present, build the upload and schema-inspection
    flow first.
-   Do not invent feature names, target columns, sample metrics, or
    units.
-   Summarize assumptions and ask for confirmation only where necessary.

### Stage 2 --- Establish the design system

-   Create reusable colors, typography, spacing, radii, shadows, and
    motion tokens.
-   Implement responsive navigation and shared components.
-   Build the landing page and dashboard empty states.
-   Confirm the ASU-inspired palette is consistent.

### Stage 3 --- Implement the backend and ML workflow

-   Implement upload, profiling, preprocessing, model training,
    evaluation, artifact storage, and prediction.
-   Add validation and tests.
-   Ensure preprocessing is fitted only on training data.

### Stage 4 --- Connect the frontend

-   Connect all pages to real API responses.
-   Replace all placeholders with real data states.
-   Add useful progress and error feedback.
-   Verify prediction inputs match the trained feature schema.

### Stage 5 --- Verify and document

-   Run tests, linting, and type checks.
-   Fix runtime and build errors.
-   Test the complete flow from upload to prediction.
-   Update README with exact commands, environment variables, API
    details, and known limitations.

At the end of each stage, report: - What was implemented - Files created
or changed - Commands/tests run and their outcomes - Decisions or
assumptions requiring user confirmation - The next recommended step

## 10. Acceptance criteria

The project is complete when: - The app starts locally using documented
commands. - A user can upload and inspect their own CSV/XLSX dataset. -
The target variable and feature schema are confirmed from actual data. -
All three required model families can be trained when the data supports
them. - The models are evaluated on a fair held-out split using MAE,
RMSE, and R². - The UI displays genuine results rather than invented
metrics. - A user can submit valid feature values and receive a
prediction from a saved trained pipeline. - Errors and empty states are
understandable. - The design is responsive, accessible, polished, and
consistently ASU-inspired. - Tests and setup documentation are included.

------------------------------------------------------------------------

## Final instruction

Start by inspecting the existing repository. Do not overwrite working
code or generate a large amount of boilerplate before understanding the
project. If the dataset is not yet available, create the application
foundation and dataset-upload workflow, then wait for the real data
before implementing dataset-specific preprocessing, target selection,
and prediction fields.

Prioritize correctness, clarity, and a premium user experience over
unnecessary complexity. The finished application should look futuristic
and feel smooth, but the machine-learning results must remain honest,
reproducible, and grounded in the user's actual dataset.

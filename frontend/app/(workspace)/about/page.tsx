import { Card, PageHeader } from "@/components/ui";

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: "1 · Data workflow",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Uploads (.csv, .xlsx) are size-checked, parsed as data only (no macros or code run), and stored outside any public directory under a server-generated ID.</li>
        <li>Columns are profiled: inferred type, missing values, unique counts, descriptive statistics, distributions and Pearson correlations.</li>
        <li>Text columns that contain formatted numbers (e.g. currency symbols, thousand separators) are converted to numbers, and each conversion is reported.</li>
        <li>Identifiers, date/time columns, constant columns, free text and high-cardinality categories are flagged and excluded from features by default, each with a stated reason that you can override.</li>
        <li>Rows with a missing target are dropped and counted. Nothing else is removed silently.</li>
      </ul>
    ),
  },
  {
    title: "2 · Preprocessing",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>One reproducible train/test split (default 80/20, seed 42) is shared by every model in a run.</li>
        <li>A scikit-learn <code>ColumnTransformer</code> is placed <em>inside</em> each model pipeline, so imputers, encoders and scalers are fitted on training data only — including within every cross-validation fold.</li>
        <li>Numeric features: median imputation; standard scaling for the neural network only (tree models don&apos;t need it).</li>
        <li>Categorical features: missing values become an explicit &ldquo;missing&rdquo; category. Then they&apos;re one-hot encoded (sparse), keeping each feature&apos;s 30 most frequent categories; rarer and unseen categories share one &ldquo;infrequent&rdquo; column. On large training sets, gradient boosting instead uses integer codes with native categorical splits (up to 255 categories per feature).</li>
        <li>The fitted preprocessing and model are saved together as a single pipeline, which is exactly what serves predictions.</li>
      </ul>
    ),
  },
  {
    title: "3 · Model families",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li><strong>Decision Tree</strong> — <code>DecisionTreeRegressor</code> with depth and leaf-size limits to control overfitting.</li>
        <li><strong>Gradient Boosting</strong> — <code>GradientBoostingRegressor</code> (switches to <code>HistGradientBoostingRegressor</code> above 50,000 training rows for speed).</li>
        <li><strong>Neural Network</strong> — scikit-learn <code>MLPRegressor</code> on scaled inputs, with the target standardised during training (<code>TransformedTargetRegressor</code>) and early stopping when there is enough data. Chosen over TensorFlow for a lighter, more portable stack on tabular data.</li>
        <li>Optional light tuning: an 8-candidate randomized search per model, scored by cross-validated RMSE on the training split only. No exhaustive grids. Fits run in parallel across CPU cores. On training sets over 20,000 rows, cross-validation and tuning use 3 folds on a 20,000-row subset, and the final model is then fitted on the full training split.</li>
      </ul>
    ),
  },
  {
    title: "4 · Evaluation",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>MAE, RMSE and R² are reported on the held-out test set, which is never used for fitting, tuning or choosing a model.</li>
        <li>The recommended model is the one with the lowest <em>cross-validated</em> RMSE on the training split, so the test set stays an unbiased final check.</li>
        <li>Every run is compared with a baseline that always predicts the training-set mean. A model that can&apos;t beat it is flagged.</li>
        <li>Automatic checks warn about near-perfect R² (possible leakage), features correlated ≥ 0.98 with the target, large train/test gaps (overfitting), optimiser non-convergence, and small datasets.</li>
        <li>Diagnostics include actual-vs-predicted, residual plots, residual distributions, permutation importance (comparable across models) and built-in tree importance.</li>
      </ul>
    ),
  },
  {
    title: "5 · Limitations",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Models learn associations in historical data. They don&apos;t establish causes and may not hold if pricing rules, markets or populations change.</li>
        <li>Inputs outside the training range are extrapolations. The app warns you, but the estimate is less reliable.</li>
        <li>Metrics from a single split vary, especially for small datasets. Compare the CV standard deviation with the gaps between models.</li>
        <li>Date columns are excluded by default. If prices drift over time, a time-based split and engineered date features are better, and they aren&apos;t automated here.</li>
        <li>Every prediction is a model estimate, not a guaranteed or quoted price.</li>
      </ul>
    ),
  },
  {
    title: "6 · Reproducibility",
    body: (
      <p>
        Each run records the target, feature list, inferred feature schema, preprocessing version, scikit-learn version, model hyperparameters, split seed and sizes,
        CV folds, metrics and timestamp alongside the saved pipeline. Re-running with the same dataset, configuration and seed reproduces the same split and results.
      </p>
    ),
  },
];

export default function About() {
  return (
    <>
      <PageHeader eyebrow="About / Methodology" title="How the results are produced" description="What happens to your data, how models are trained and evaluated, and where the limits are." />
      <div className="grid gap-6 lg:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.title}>
            <h2 className="mb-3 type-h3">{s.title}</h2>
            <div className="text-sm leading-relaxed text-ink-600 [&_code]:rounded-sm [&_code]:bg-surface-100 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px]">{s.body}</div>
          </Card>
        ))}
      </div>
    </>
  );
}

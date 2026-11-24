"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useWorkspace } from "@/lib/workspace";
import { cx, fmtDate, fmtNumber, MODEL_COLORS } from "@/lib/format";
import type { ModelKey, ModelResult, TrainingResult } from "@/lib/types";
import { Alert, Badge, ButtonLink, Card, CardHeader, EmptyState, LoadingBlock, PageHeader } from "@/components/ui";
import { ActualVsPredicted, Histogram, ImportanceChart, MetricBars, ResidualScatter } from "@/features/charts";

const EXPLAIN = [
  { k: "MAE", d: "Mean absolute error — the average size of a miss, in the target's units. Lower is better and easy to interpret." },
  { k: "RMSE", d: "Root mean squared error — like MAE but penalises large misses more. Lower is better; compare it with MAE to see if a few big errors dominate." },
  { k: "R²", d: "Share of target variance explained, relative to always predicting the mean. Higher is better (1 is perfect; 0 equals the baseline; negative is worse). A high R² alone doesn't prove a model is good — check errors and residuals too." },
];

function ModelDiagnostics({ m, result }: { m: ModelResult; result: TrainingResult }) {
  const color = MODEL_COLORS[m.key];
  return (
    <motion.div key={m.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="grid gap-6 lg:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Residuals vs predicted</h3>
        <p className="mb-2 text-xs text-muted">Points should scatter evenly around zero. Funnels or curves suggest the model misses a pattern.</p>
        <ResidualScatter points={m.predictions} color={color} />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Residual distribution</h3>
        <p className="mb-2 text-xs text-muted">Ideally centred on zero and roughly symmetric.</p>
        <Histogram bins={m.residual_histogram} color={color} height={260} xLabel="residuals" />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Permutation importance (test set)</h3>
        <p className="mb-2 text-xs text-muted">Increase in RMSE when a feature&apos;s values are shuffled. Comparable across models. Correlated features can share or hide importance.</p>
        <ImportanceChart rows={m.permutation_importance} color={color} />
      </div>
      <div>
        {m.native_importance ? (
          <>
            <h3 className="mb-2 text-sm font-semibold">Built-in tree importance</h3>
            <p className="mb-2 text-xs text-muted">Impurity-based importance from training, per encoded feature. Can favour high-cardinality features.</p>
            <ImportanceChart rows={m.native_importance} color={color} />
          </>
        ) : (
          <>
            <h3 className="mb-2 text-sm font-semibold">Configuration</h3>
            <p className="mb-2 text-xs text-muted">Neural networks have no built-in feature importance; use the permutation view.</p>
          </>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
          {Object.entries(m.hyperparameters).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface-50 px-2.5 py-2"><dt className="text-muted">{k}</dt><dd className="font-mono">{Array.isArray(v) ? v.join(", ") : typeof v === "number" ? fmtNumber(v, 5) : String(v)}</dd></div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-muted">{m.estimator} · fit in {m.fit_seconds}s{m.tuned ? " · tuned with CV" : ""} · {result.split.n_train.toLocaleString()} training rows</p>
      </div>
    </motion.div>
  );
}

export default function ComparePage() {
  const ws = useWorkspace();
  const runs = useAsync(() => api.runs(), []);
  const completed = runs.data?.filter((r) => r.status === "completed") ?? [];
  const runId = completed.find((r) => r.id === ws.runId)?.id ?? completed[0]?.id ?? null;
  const run = useAsync(runId ? () => api.run(runId) : null, [runId]);
  const [tab, setTab] = useState<ModelKey | null>(null);

  if (runs.loading || (runId && run.loading)) return <><PageHeader eyebrow="Model Comparison" title="Compare on held-out data" /><LoadingBlock rows={4} /></>;
  if (runs.error) return <Alert tone="error">{runs.error.message}</Alert>;
  if (!runId || !run.data?.result) {
    return (
      <>
        <PageHeader eyebrow="Model Comparison" title="Compare on held-out data" />
        <EmptyState title="No completed training run" description="Train at least one model to compare MAE, RMSE and R² on a shared held-out test set." action={<ButtonLink href="/training">Go to Model Training</ButtonLink>} />
      </>
    );
  }

  const r = run.data.result;
  const models = Object.values(r.models).filter(Boolean) as ModelResult[];
  const active = models.find((m) => m.key === tab) ?? models.find((m) => m.key === r.best_model) ?? models[0];
  const bars = (metric: "mae" | "rmse" | "r2") => [
    ...models.map((m) => ({ key: m.key, label: m.label, value: m.test_metrics[metric] })),
    ...(metric === "r2" ? [] : [{ key: "baseline", label: "Mean baseline", value: r.baseline.test_metrics[metric] }]),
  ];

  return (
    <>
      <PageHeader eyebrow="Model Comparison" title="Compare on held-out data"
        description={<>Target <span className="font-semibold text-ink">{r.target}</span>{r.target_unit ? ` (${r.target_unit})` : ""} · {run.data.dataset_name} · trained {fmtDate(r.trained_at)}</>}
        action={completed.length > 1 ? (
          <label className="text-sm"><span className="sr-only">Training run</span>
            <select className="input !w-auto" value={runId} onChange={(e) => ws.setRunId(e.target.value)}>
              {completed.map((c) => <option key={c.id} value={c.id}>{c.result_summary?.target} · {c.dataset_name} · {fmtDate(c.created_at)}</option>)}
            </select>
          </label>
        ) : undefined} />

      <div className="space-y-6">
        <div className="rounded-2xl border border-maroon-700 bg-gradient-to-br from-ink via-ink-800 to-maroon-900 p-6 text-white shadow-lift">
          <p className="label !text-gold">Recommended model</p>
          <p className="mt-2 type-h2 sm:text-2xl">{r.models[r.best_model]?.label}</p>
          <p className="mt-1 max-w-3xl text-sm text-white/75">{r.best_model_reason}</p>
          <p className="mt-3 text-xs text-white/60">
            All metrics below are computed on the same held-out test set of {r.split.n_test.toLocaleString()} rows ({Math.round(r.split.test_size * 100)}%, seed {r.split.random_state}), which no model saw during training or tuning.
          </p>
        </div>

        {r.data_rows && r.data_rows.used < r.data_rows.available && (
          <Alert tone="info" title="Trained on a sample">
            {r.data_rows.used.toLocaleString()} of {r.data_rows.available.toLocaleString()} rows with a known target were randomly sampled (seed {r.split.random_state}) for this run.
          </Alert>
        )}
        {r.warnings.map((w) => <Alert key={w}>{w}</Alert>)}

        <Card className="!p-0 overflow-hidden">
          <div className="p-5 pb-2"><h2 className="type-h3">Test-set metrics</h2></div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-surface-200">
                  <th scope="col" className="px-5 py-2 text-left font-medium">Model</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">MAE ↓</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">RMSE ↓</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">R² ↑</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">CV RMSE (train)</th>
                  <th scope="col" className="px-5 py-2 text-right font-medium">Train R²</th>
                </tr>
              </thead>
              <tbody>
                {models.map((m) => (
                  <tr key={m.key} className={cx("border-b border-surface-100", m.key === r.best_model && "bg-maroon-50/50")}>
                    <th scope="row" className="px-5 py-3 text-left font-medium">
                      <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: MODEL_COLORS[m.key] }} />{m.label}{m.key === r.best_model && <Badge tone="maroon">Recommended</Badge>}</span>
                      {m.warnings.map((w) => <span key={w} className="mt-1 block text-xs font-normal text-amber-900">⚠ {w}</span>)}
                    </th>
                    <td className="px-3 py-3 text-right font-mono">{fmtNumber(m.test_metrics.mae)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtNumber(m.test_metrics.rmse)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtNumber(m.test_metrics.r2)}</td>
                    <td className="px-3 py-3 text-right font-mono text-muted">{fmtNumber(m.cv_rmse_mean)} <span className="text-xs">± {fmtNumber(m.cv_rmse_std, 2)}</span></td>
                    <td className="px-5 py-3 text-right font-mono text-muted">{fmtNumber(m.train_metrics.r2)}</td>
                  </tr>
                ))}
                <tr className="text-muted">
                  <th scope="row" className="px-5 py-3 text-left font-medium">Mean baseline <span className="block text-xs font-normal">{r.baseline.description}</span></th>
                  <td className="px-3 py-3 text-right font-mono">{fmtNumber(r.baseline.test_metrics.mae)}</td>
                  <td className="px-3 py-3 text-right font-mono">{fmtNumber(r.baseline.test_metrics.rmse)}</td>
                  <td className="px-3 py-3 text-right font-mono">{fmtNumber(r.baseline.test_metrics.r2)}</td>
                  <td className="px-3 py-3 text-right">—</td><td className="px-5 py-3 text-right">—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid gap-6 md:grid-cols-3">
          {(["mae", "rmse", "r2"] as const).map((k, i) => (
            <Card key={k}>
              <h3 className="type-h4">{EXPLAIN[i].k}</h3>
              <p className="mb-3 mt-1 text-xs leading-relaxed text-muted">{EXPLAIN[i].d}</p>
              <MetricBars data={bars(k)} metric={EXPLAIN[i].k} />
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader title="Actual vs predicted (test set)" subtitle="Each point is a test row. Points on the dashed diagonal are perfect predictions. Up to 1,000 points per model are shown." />
          <ActualVsPredicted series={models.map((m) => ({ key: m.key, label: m.label, points: m.predictions }))} unit={r.target_unit} />
        </Card>

        <Card>
          <CardHeader title="Model diagnostics" />
          <div role="tablist" aria-label="Model" className="mb-5 inline-flex rounded-xl bg-surface-100 p-1">
            {models.map((m) => (
              <button key={m.key} role="tab" aria-selected={active.key === m.key} onClick={() => setTab(m.key)}
                className={cx("relative rounded-lg px-4 py-1.5 text-sm font-medium transition", active.key === m.key ? "text-ink" : "text-muted hover:text-ink")}>
                {active.key === m.key && <motion.span layoutId="diag-tab" className="absolute inset-0 rounded-lg bg-white shadow-card" />}
                <span className="relative">{m.label}</span>
              </button>
            ))}
          </div>
          <ModelDiagnostics m={active} result={r} />
        </Card>

        <div className="flex justify-end"><ButtonLink href="/predict">Predict with these models →</ButtonLink></div>
      </div>
    </>
  );
}

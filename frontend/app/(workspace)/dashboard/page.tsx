"use client";

import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useWorkspace } from "@/lib/workspace";
import { fmtDate, fmtNumber, MODEL_COLORS } from "@/lib/format";
import { Counter, Rise, Stagger, Tilt } from "@/components/motion";
import { Alert, Badge, ButtonLink, Card, CardHeader, EmptyState, LoadingBlock, PageHeader, Stat } from "@/components/ui";
import { Histogram } from "@/features/charts";

const intFmt = (n: number) => Math.round(n).toLocaleString();
const numFmt = (n: number) => fmtNumber(n);

export default function Dashboard() {
  const ws = useWorkspace();
  const health = useAsync(() => api.health(), []);
  const datasets = useAsync(() => api.datasets(), []);
  const runs = useAsync(() => api.runs(), []);

  const dataset = datasets.data?.find((d) => d.id === ws.datasetId) ?? datasets.data?.[0] ?? null;
  const profile = useAsync(dataset?.status === "ready" ? () => api.profile(dataset.id) : null, [dataset?.id, dataset?.status]);
  const datasetRuns = runs.data?.filter((r) => r.dataset_id === dataset?.id) ?? [];
  const lastRun = datasetRuns.find((r) => r.id === ws.runId) ?? datasetRuns[0] ?? null;
  const completed = datasetRuns.filter((r) => r.status === "completed");
  const lastDone = completed.find((r) => r.id === ws.runId) ?? completed[0] ?? null;
  const summary = lastDone?.result_summary;
  const best = summary ? summary.models[summary.best_model] : null;
  const targetCol = summary ? profile.data?.columns.find((c) => c.name === summary.target) : null;

  if (datasets.loading || runs.loading) return <><PageHeader eyebrow="Dashboard" title="Overview" /><LoadingBlock rows={3} /></>;

  if (health.error) {
    return (
      <>
        <PageHeader eyebrow="Dashboard" title="Overview" />
        <Alert tone="error" title="Backend unavailable">{health.error.message} Start it with <code className="font-mono">uvicorn app.main:app --reload</code> in <code className="font-mono">backend/</code>.</Alert>
      </>
    );
  }

  if (!dataset) {
    return (
      <>
        <PageHeader eyebrow="Dashboard" title="Welcome" description="Your workspace is empty. Everything shown here will come from your own data and training runs." />
        <EmptyState title="Upload a dataset to begin" description="Bring a CSV or Excel file containing historical records and the premium price you want to predict. We'll profile it before any modelling." action={<ButtonLink href="/datasets">Upload dataset</ButtonLink>} />
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Dashboard" title="Overview" description={<>Active dataset: <span className="font-semibold text-ink">{dataset.name}</span> · uploaded {fmtDate(dataset.uploaded_at)}</>}
        action={<ButtonLink href="/datasets" variant="secondary">Change dataset</ButtonLink>} />

      <Stagger className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Rise><Tilt><Stat label="Rows" value={dataset.n_rows !== null ? <Counter value={dataset.n_rows} format={intFmt} /> : <span className="capitalize">{dataset.status}</span>} hint={dataset.n_columns !== null ? `${dataset.n_columns} columns` : dataset.stage} /></Tilt></Rise>
        <Rise><Tilt><Stat label="Target" value={<span className="block truncate text-xl sm:text-2xl">{summary?.target ?? "Not set"}</span>} hint={summary ? (summary.target_unit ?? "No unit specified") : "Choose it when training"} /></Tilt></Rise>
        <Rise><Tilt><Stat label="Training status" value={<span className="capitalize">{lastRun?.status ?? "None"}</span>} hint={lastRun ? fmtDate(lastRun.created_at) : "No runs for this dataset"} /></Tilt></Rise>
        <Rise><Tilt><Stat accent label="Recommended model" value={best?.label ?? "—"} hint={best ? "Lowest cross-validated RMSE" : "Available after evaluation"} /></Tilt></Rise>
      </Stagger>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Held-out test metrics" subtitle={summary ? `${summary.split.n_test.toLocaleString()} test rows never seen in training` : undefined}
            action={summary && <ButtonLink href="/compare" variant="secondary" className="py-1.5! text-xs">Full comparison</ButtonLink>} />
          {!summary ? (
            <div className="rounded-xl bg-surface-50 p-6 text-center text-sm text-muted">
              Metrics appear here once a training run completes. <ButtonLink href="/training" variant="ghost" className="px-2! py-1! text-maroon">Train models →</ButtonLink>
            </div>
          ) : (
            <div className="space-y-3">
              {Object.entries(summary.models).map(([key, m]) => m && (
                <div key={key} className="flex flex-wrap items-center gap-4 rounded-xl border border-surface-200 p-4">
                  <span className="flex min-w-[160px] items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: MODEL_COLORS[key] }} />{m.label}{key === summary.best_model && <Badge tone="maroon">Best</Badge>}</span>
                  <dl className="grid flex-1 grid-cols-3 gap-3 text-xs">
                    <div><dt className="text-muted">MAE</dt><dd className="type-metric text-base text-ink"><Counter value={m.test_metrics.mae} format={numFmt} /></dd></div>
                    <div><dt className="text-muted">RMSE</dt><dd className="type-metric text-base text-ink"><Counter value={m.test_metrics.rmse} format={numFmt} /></dd></div>
                    <div><dt className="text-muted">R²</dt><dd className="type-metric text-base text-ink">{m.test_metrics.r2 === null ? "—" : <Counter value={m.test_metrics.r2} format={numFmt} />}</dd></div>
                  </dl>
                </div>
              ))}
              <p className="text-xs text-muted">Mean-prediction baseline: MAE {fmtNumber(summary.baseline.mae)} · RMSE {fmtNumber(summary.baseline.rmse)}</p>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title={targetCol ? `Distribution of ${targetCol.name}` : "Target distribution"} subtitle={targetCol ? "Historical values in the uploaded dataset" : undefined} />
          {profile.loading ? <LoadingBlock rows={2} /> : targetCol?.histogram?.length ? (
            <>
              <Histogram bins={targetCol.histogram} xLabel={targetCol.name} />
              {targetCol.stats && <p className="mt-2 text-xs text-muted">Median {fmtNumber(targetCol.stats.median)} · mean {fmtNumber(targetCol.stats.mean)} · range {fmtNumber(targetCol.stats.min)} – {fmtNumber(targetCol.stats.max)}</p>}
            </>
          ) : (
            <div className="rounded-xl bg-surface-50 p-6 text-center text-sm text-muted">The target is confirmed when you configure training; its distribution will show here.</div>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          { href: "/datasets", t: "Explore data", d: "Schema, quality, distributions, correlations" },
          { href: "/training", t: "Train models", d: "Decision Tree, Gradient Boosting, Neural Network" },
          { href: "/predict", t: "Predict a price", d: "Use a saved pipeline with validated inputs" },
        ].map((a) => (
          <Tilt key={a.href}>
            <a href={a.href} className="card group block p-5 transition hover:border-maroon/30 hover:shadow-lift">
              <p className="type-h4 text-ink group-hover:text-maroon">{a.t} →</p>
              <p className="mt-1 text-sm text-muted">{a.d}</p>
            </a>
          </Tilt>
        ))}
      </div>
    </>
  );
}

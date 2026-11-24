"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, ApiError } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useWorkspace } from "@/lib/workspace";
import { isActive } from "@/lib/runs";
import { cx, fmtDate, fmtNumber, MODEL_COLORS } from "@/lib/format";
import type { DatasetProfile, ModelKey, TrainingDefaults, TrainingRun, TrainRequest } from "@/lib/types";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, EmptyState, LoadingBlock, PageHeader, Progress, Spinner } from "@/components/ui";

const MODEL_OPTIONS: { key: ModelKey; label: string; note: string }[] = [
  { key: "decision_tree", label: "Decision Tree", note: "Interpretable splits; unscaled inputs" },
  { key: "gradient_boosting", label: "Gradient Boosting", note: "Sequential shallow trees; unscaled inputs" },
  { key: "neural_network", label: "Neural Network", note: "MLP; scaled inputs and target" },
];

const DEFAULT_HP: TrainRequest["hyperparameters"] = {
  decision_tree: { max_depth: 8, min_samples_leaf: 5 },
  gradient_boosting: { n_estimators: 300, learning_rate: 0.05, max_depth: 3, subsample: 0.8 },
  neural_network: { hidden_layers: [64, 32], alpha: 0.001, learning_rate: 0.001, max_iter: 800 },
};

function Field({ label, hint, children, id }: { label: string; hint?: string; children: React.ReactNode; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function NumberInput({ id, value, onChange, step = "any", min, max }: { id: string; value: number | null; onChange: (v: number | null) => void; step?: string; min?: number; max?: number }) {
  return <input id={id} type="number" className="input" step={step} min={min} max={max} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
}

function CancelControl({ run, onUpdate }: { run: TrainingRun; onUpdate: (r: TrainingRun) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (run.status === "cancelling") {
    return <p className="mt-4 flex items-center gap-2 text-sm text-gold"><Spinner /> Cancelling — stopping all training processes…</p>;
  }
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.cancelRun(run.id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't cancel the run.");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  return (
    <div className="mt-4">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-3" role="group" aria-label="Confirm cancel">
          <p className="mr-auto text-sm text-white/85">Stop this run? Progress so far is discarded.</p>
          <button className="rounded-lg px-3 py-1.5 text-sm font-medium text-white/80 hover:bg-white/10" onClick={() => setConfirming(false)} autoFocus>
            Keep training
          </button>
          <Button variant="gold" className="!px-3 !py-1.5" loading={busy} onClick={cancel}>Yes, cancel</Button>
        </div>
      ) : (
        <button className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-sm font-medium text-white/85 transition hover:border-gold/60 hover:text-white"
          onClick={() => setConfirming(true)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
          Cancel training
        </button>
      )}
      {error && <p className="mt-2 text-xs text-gold-100" role="alert">{error}</p>}
    </div>
  );
}

function RunStatus({ run, onUpdate }: { run: TrainingRun; onUpdate: (r: TrainingRun) => void }) {
  const r = run.result;
  return (
    <Card className={cx("overflow-hidden", isActive(run.status) ? "!border-maroon-700 !bg-ink text-white" : "")}>
      {isActive(run.status) && (
        <div className="on-dark">
          <div className="mb-4 flex items-center justify-between">
            <p className="type-h3">{run.status === "queued" ? "Waiting to start" : run.status === "cancelling" ? "Cancelling training" : "Training in progress"}</p>
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-60" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gold" /></span>
          </div>
          <div className="[&_*]:!text-white/80"><Progress value={run.progress} label={run.stage} /></div>
          {run.status !== "cancelling" && <p className="mt-3 text-xs text-white/60">You can leave this page — training continues on the server.</p>}
          <CancelControl run={run} onUpdate={onUpdate} />
        </div>
      )}
      {run.status === "cancelled" && (
        <Alert tone="info" title="Training cancelled">No models from this run were saved. Adjust the settings below and train again when you&apos;re ready.</Alert>
      )}
      {run.status === "failed" && <Alert tone="error" title="Training failed">{run.error}</Alert>}
      {run.status === "completed" && r && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <CardHeader title="Training complete" subtitle={`${r.split.n_train.toLocaleString()} train / ${r.split.n_test.toLocaleString()} test rows · ${r.duration_seconds}s`}
            action={<ButtonLink href="/compare">Compare models →</ButtonLink>} />
          <div className="grid gap-3 sm:grid-cols-3">
            {Object.values(r.models).map((m) => m && (
              <div key={m.key} className={cx("rounded-xl border p-4", m.key === r.best_model ? "border-maroon bg-maroon-50" : "border-surface-200")}>
                <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: MODEL_COLORS[m.key] }} /><span className="text-sm font-semibold">{m.label}</span>{m.key === r.best_model && <Badge tone="maroon">Recommended</Badge>}</div>
                <dl className="mt-2 grid grid-cols-3 gap-1 text-xs">
                  <div><dt className="text-muted">MAE</dt><dd className="font-mono">{fmtNumber(m.test_metrics.mae)}</dd></div>
                  <div><dt className="text-muted">RMSE</dt><dd className="font-mono">{fmtNumber(m.test_metrics.rmse)}</dd></div>
                  <div><dt className="text-muted">R²</dt><dd className="font-mono">{fmtNumber(m.test_metrics.r2)}</dd></div>
                </dl>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">{r.best_model_reason}</p>
          {[...r.warnings, ...r.notes].length > 0 && <div className="mt-3 space-y-2">{r.warnings.map((w) => <Alert key={w}>{w}</Alert>)}{r.notes.map((n) => <Alert key={n} tone="info">{n}</Alert>)}</div>}
        </motion.div>
      )}
    </Card>
  );
}

function TrainForm({ datasetId, profile, onStarted, defaultRows, maxRows }: {
  datasetId: string; profile: DatasetProfile; onStarted: (r: TrainingRun) => void; defaultRows: number; maxRows: number;
}) {
  const numericCols = profile.columns.filter((c) => c.inferred_type === "numeric").map((c) => c.name);
  const candidates = profile.target_candidates.map((c) => c.name);
  const [target, setTarget] = useState<string>("");
  const [defaults, setDefaults] = useState<TrainingDefaults | null>(null);
  const [features, setFeatures] = useState<Set<string>>(new Set());
  const [models, setModels] = useState<Set<ModelKey>>(new Set(MODEL_OPTIONS.map((m) => m.key)));
  const [testSize, setTestSize] = useState(0.2);
  const [seed, setSeed] = useState<number | null>(42);
  const [folds, setFolds] = useState<number | null>(5);
  const [tune, setTune] = useState(true);
  const [unit, setUnit] = useState("");
  const [hp, setHp] = useState(DEFAULT_HP);
  const [rows, setRows] = useState<number | null>(Math.min(defaultRows, profile.n_rows));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (!target) { setDefaults(null); return; }
    let cancelled = false;
    api.trainingDefaults(datasetId, target).then((d) => {
      if (cancelled) return;
      setDefaults(d);
      setFeatures(new Set(d.suggested_features));
    }).catch((e) => setError(e));
    return () => { cancelled = true; };
  }, [datasetId, target]);

  const featureCols = profile.columns.filter((c) => c.name !== target);
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const run = await api.train({
        dataset_id: datasetId, target, features: featureCols.map((c) => c.name).filter((n) => features.has(n)),
        models: MODEL_OPTIONS.map((m) => m.key).filter((k) => models.has(k)),
        test_size: testSize, random_state: seed ?? 42, cv_folds: folds ?? 5, tune, target_unit: unit.trim() || null, hyperparameters: hp,
        max_rows: Math.max(1000, Math.min(rows ?? defaultRows, maxRows)),
      });
      onStarted(run);
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <CardHeader title="1 · Target variable" subtitle="The numeric column the models will learn to predict. Confirm it represents the premium price." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="target" label="Target column">
            <select id="target" className="input" value={target} onChange={(e) => setTarget(e.target.value)} required>
              <option value="">Select a target…</option>
              {candidates.length > 0 && <optgroup label="Suggested">{candidates.map((c) => <option key={c}>{c}</option>)}</optgroup>}
              <optgroup label="Other numeric columns">{numericCols.filter((c) => !candidates.includes(c)).map((c) => <option key={c}>{c}</option>)}</optgroup>
            </select>
          </Field>
          <Field id="unit" label="Unit / currency (optional)" hint="Shown next to predictions. Leave blank if the dataset doesn't establish one.">
            <input id="unit" className="input" maxLength={20} placeholder="e.g. USD" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </Field>
        </div>
      </Card>

      <AnimatePresence>
        {target && defaults && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
            <Card>
              <CardHeader title="2 · Features" subtitle={`${features.size} of ${featureCols.length} selected. Default exclusions are explained — override them only if you're sure.`}
                action={<div className="flex gap-2"><Button type="button" variant="ghost" className="!py-1.5 text-xs" onClick={() => setFeatures(new Set(defaults.suggested_features))}>Reset to suggested</Button></div>} />
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {featureCols.map((c) => {
                  const reason = defaults.excluded[c.name];
                  const on = features.has(c.name);
                  return (
                    <li key={c.name}>
                      <label className={cx("flex h-full cursor-pointer gap-3 rounded-xl border p-3 transition", on ? "border-maroon/50 bg-maroon-50/60" : "border-surface-200 hover:border-surface-300")}>
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-maroon" checked={on} onChange={() => setFeatures(toggle(features, c.name))} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{c.name}</span>
                          <span className="text-xs text-muted">{c.inferred_type}{c.missing ? ` · ${c.missing_pct}% missing` : ""}</span>
                          {reason && <span className="mt-1 block text-xs text-amber-900">{reason}</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Card>

            <Card>
              <CardHeader title="3 · Models & evaluation" subtitle="All selected models share one train/test split, so their test metrics are directly comparable." />
              <div className="grid gap-3 sm:grid-cols-3">
                {MODEL_OPTIONS.map((m) => (
                  <label key={m.key} className={cx("flex cursor-pointer gap-3 rounded-xl border p-3 transition", models.has(m.key) ? "border-maroon/50 bg-maroon-50/60" : "border-surface-200")}>
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-maroon" checked={models.has(m.key)} onChange={() => setModels(toggle(models, m.key))} />
                    <span><span className="block text-sm font-semibold">{m.label}</span><span className="text-xs text-muted">{m.note}</span></span>
                  </label>
                ))}
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field id="test" label={`Test split: ${Math.round(testSize * 100)}%`} hint="Held out; never used for tuning.">
                  <input id="test" type="range" min={0.1} max={0.5} step={0.05} value={testSize} onChange={(e) => setTestSize(Number(e.target.value))} className="w-full accent-maroon" />
                </Field>
                <Field id="seed" label="Random seed" hint="Same seed → same split and results."><NumberInput id="seed" value={seed} onChange={setSeed} step="1" min={0} /></Field>
                <Field id="folds" label="CV folds" hint="Cross-validation on the training split."><NumberInput id="folds" value={folds} onChange={setFolds} step="1" min={2} max={10} /></Field>
                <Field id="tune" label="Light tuning" hint="8-candidate randomized search per model.">
                  <label className="flex h-[38px] items-center gap-2 text-sm"><input id="tune" type="checkbox" className="h-4 w-4 accent-maroon" checked={tune} onChange={(e) => setTune(e.target.checked)} /> Enable</label>
                </Field>
              </div>
              {profile.n_rows > 1000 && (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field id="rows" label="Max training rows"
                    hint={profile.n_rows > (rows ?? 0)
                      ? `A reproducible random sample of ${(rows ?? 0).toLocaleString()} of ${profile.n_rows.toLocaleString()} rows will be used. More rows = slower training (max ${maxRows.toLocaleString()}).`
                      : `All ${profile.n_rows.toLocaleString()} rows will be used.`}>
                    <NumberInput id="rows" value={rows} step="1000" min={1000} max={maxRows} onChange={setRows} />
                  </Field>
                </div>
              )}
              <details className="group mt-5 rounded-xl border border-surface-200 p-4">
                <summary className="cursor-pointer text-sm font-semibold text-ink">Advanced hyperparameters {tune && <span className="font-normal text-muted">(used as starting values; tuning may override the searched ones)</span>}</summary>
                <div className="mt-4 grid gap-5 lg:grid-cols-3">
                  <fieldset className="space-y-3"><legend className="label mb-2">Decision Tree</legend>
                    <Field id="dt-depth" label="Max depth" hint="Blank = unlimited (overfits easily)"><NumberInput id="dt-depth" value={hp.decision_tree.max_depth} step="1" min={1} onChange={(v) => setHp({ ...hp, decision_tree: { ...hp.decision_tree, max_depth: v } })} /></Field>
                    <Field id="dt-leaf" label="Min samples per leaf"><NumberInput id="dt-leaf" value={hp.decision_tree.min_samples_leaf} step="1" min={1} onChange={(v) => setHp({ ...hp, decision_tree: { ...hp.decision_tree, min_samples_leaf: v ?? 1 } })} /></Field>
                  </fieldset>
                  <fieldset className="space-y-3"><legend className="label mb-2">Gradient Boosting</legend>
                    <Field id="gb-n" label="Trees"><NumberInput id="gb-n" value={hp.gradient_boosting.n_estimators} step="1" min={10} onChange={(v) => setHp({ ...hp, gradient_boosting: { ...hp.gradient_boosting, n_estimators: v ?? 300 } })} /></Field>
                    <Field id="gb-lr" label="Learning rate"><NumberInput id="gb-lr" value={hp.gradient_boosting.learning_rate} onChange={(v) => setHp({ ...hp, gradient_boosting: { ...hp.gradient_boosting, learning_rate: v ?? 0.05 } })} /></Field>
                    <Field id="gb-d" label="Tree depth"><NumberInput id="gb-d" value={hp.gradient_boosting.max_depth} step="1" min={1} onChange={(v) => setHp({ ...hp, gradient_boosting: { ...hp.gradient_boosting, max_depth: v ?? 3 } })} /></Field>
                  </fieldset>
                  <fieldset className="space-y-3"><legend className="label mb-2">Neural Network</legend>
                    <Field id="nn-h" label="Hidden layers" hint="Comma-separated units, e.g. 64,32">
                      <input id="nn-h" className="input" defaultValue={hp.neural_network.hidden_layers.join(",")}
                        onChange={(e) => { const l = e.target.value.split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => n > 0); if (l.length) setHp({ ...hp, neural_network: { ...hp.neural_network, hidden_layers: l } }); }} />
                    </Field>
                    <Field id="nn-a" label="L2 penalty (alpha)"><NumberInput id="nn-a" value={hp.neural_network.alpha} onChange={(v) => setHp({ ...hp, neural_network: { ...hp.neural_network, alpha: v ?? 0.001 } })} /></Field>
                    <Field id="nn-it" label="Max iterations"><NumberInput id="nn-it" value={hp.neural_network.max_iter} step="1" min={50} onChange={(v) => setHp({ ...hp, neural_network: { ...hp.neural_network, max_iter: v ?? 800 } })} /></Field>
                  </fieldset>
                </div>
              </details>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <Alert tone="error" title="Can't start training">
          {error.message}
          {error.details?.map((d, i) => <p key={i} className="text-xs">{d.field ? `${d.field}: ` : ""}{d.message}</p>)}
        </Alert>
      )}
      <div className="flex justify-end">
        <Button type="submit" loading={busy} disabled={!target || features.size === 0 || models.size === 0} className="!px-6 !py-3">
          Train {models.size} model{models.size === 1 ? "" : "s"}
        </Button>
      </div>
    </form>
  );
}

export default function TrainingPage() {
  const ws = useWorkspace();
  const datasets = useAsync(() => api.datasets(), []);
  const dataset = datasets.data?.find((d) => d.id === ws.datasetId) ?? datasets.data?.[0] ?? null;
  const profile = useAsync(dataset?.status === "ready" ? () => api.profile(dataset.id) : null, [dataset?.id, dataset?.status]);
  const runs = useAsync(() => api.runs(), []);
  const limits = useAsync(() => api.limits(), []);
  const [run, setRun] = useState<TrainingRun | null>(null);

  // Resume an in-flight run for this workspace after navigation.
  useEffect(() => {
    if (!run && ws.ready && ws.runId) api.run(ws.runId).then((r) => { if (isActive(r.status)) setRun(r); }).catch(() => {});
  }, [ws.ready, ws.runId, run]);

  useEffect(() => {
    if (!run || !isActive(run.status)) return;
    const t = setInterval(async () => {
      try {
        const r = await api.run(run.id);
        setRun(r);
        if (!isActive(r.status)) runs.reload();
      } catch { /* transient; keep polling */ }
    }, 1000);
    return () => clearInterval(t);
  }, [run, runs]);

  const recent = useMemo(() => runs.data?.slice(0, 6) ?? [], [runs.data]);

  if (datasets.loading) return <LoadingBlock />;
  if (!dataset) {
    return (
      <>
        <PageHeader eyebrow="Model Training" title="Train three model families" />
        <EmptyState title="Upload a dataset first" description="Training needs a profiled dataset so the target and features can be chosen from real columns." action={<ButtonLink href="/datasets">Go to Dataset Explorer</ButtonLink>} />
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Model Training" title="Train three model families" description={<>Dataset: <span className="font-semibold text-ink">{dataset.name}</span> · {dataset.n_rows?.toLocaleString() ?? "—"} rows. Preprocessing is fitted on the training split only, inside each model&apos;s pipeline.</>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {run && <RunStatus run={run} onUpdate={(r) => { setRun(r); runs.reload(); }} />}
          {profile.loading && <LoadingBlock rows={3} />}
          {profile.error && <Alert tone="error">{profile.error.message}</Alert>}
          {dataset.status === "processing" && <Alert tone="info" title="Dataset still processing">Training opens once {dataset.name} has been converted and profiled. Check the Dataset Explorer for progress.</Alert>}
          {profile.data && <TrainForm datasetId={dataset.id} profile={profile.data}
            defaultRows={limits.data?.default_train_rows ?? 250_000} maxRows={limits.data?.max_train_rows ?? 2_000_000} onStarted={(r) => { setRun(r); ws.setRunId(r.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
        </div>
        <aside>
          <Card className="!p-4">
            <p className="label mb-3">Recent runs</p>
            {recent.length === 0 && <p className="text-sm text-muted">No runs yet.</p>}
            <ul className="space-y-2">
              {recent.map((r) => (
                <li key={r.id}>
                  <button onClick={() => ws.setRunId(r.id)} className={cx("w-full rounded-xl border p-3 text-left text-xs transition hover:border-maroon/40", ws.runId === r.id ? "border-maroon bg-maroon-50" : "border-surface-200")}>
                    <div className="flex items-center justify-between"><span className="font-semibold text-ink">{r.result_summary?.target ?? r.dataset_name}</span>
                      <Badge tone={r.status === "completed" ? "success" : r.status === "failed" ? "maroon" : r.status === "cancelled" ? "neutral" : "gold"}>{r.status}</Badge></div>
                    <p className="mt-1 text-muted">{r.dataset_name} · {fmtDate(r.created_at)}</p>
                  </button>
                </li>
              ))}
            </ul>
            {ws.runId && <ButtonLink href="/compare" variant="secondary" className="mt-3 w-full">View selected run</ButtonLink>}
          </Card>
        </aside>
      </div>
    </>
  );
}

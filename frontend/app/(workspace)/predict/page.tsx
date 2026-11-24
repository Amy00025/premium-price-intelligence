"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, ApiError } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useWorkspace } from "@/lib/workspace";
import { cx, fmtDate, fmtNumber, fmtWithUnit } from "@/lib/format";
import type { FeatureSchema, PredictionResponse, TrainedModel } from "@/lib/types";
import { Counter } from "@/components/motion";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, EmptyState, LoadingBlock, PageHeader } from "@/components/ui";

function FeatureInput({ f, value, error, onChange }: { f: FeatureSchema; value: string; error?: string; onChange: (v: string) => void }) {
  const id = `f-${f.name}`;
  const describedBy = `${id}-hint${error ? ` ${id}-err` : ""}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">{f.name} <span className="text-maroon" aria-hidden>*</span></label>
      {f.type === "numeric" ? (
        <input id={id} type="number" inputMode="decimal" step={f.is_integer ? "1" : "any"} required aria-invalid={!!error} aria-describedby={describedBy}
          className={cx("input", error && "!border-maroon")} value={value} placeholder={`e.g. ${fmtNumber(f.is_integer ? Math.round(f.median) : f.median)}`} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <select id={id} required aria-invalid={!!error} aria-describedby={describedBy} className={cx("input", error && "!border-maroon")} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select…</option>
          {f.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      )}
      <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
        {f.type === "numeric" ? `Training range ${fmtNumber(f.min)} – ${fmtNumber(f.max)}${f.is_integer ? " · whole number" : ""}` : `${f.categories.length} categories seen in training`}
      </p>
      {error && <p id={`${id}-err`} className="mt-1 text-xs font-medium text-maroon">{error}</p>}
    </div>
  );
}

export default function PredictPage() {
  const ws = useWorkspace();
  const models = useAsync(() => api.models(), []);
  const [selected, setSelected] = useState<string>("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const keyOf = (m: TrainedModel) => `${m.run_id}:${m.model}`;
  useEffect(() => {
    if (!models.data?.length || selected) return;
    const inRun = models.data.filter((m) => m.run_id === ws.runId);
    const pick = inRun.find((m) => m.is_best) ?? models.data.find((m) => m.is_best) ?? models.data[0];
    setSelected(keyOf(pick));
  }, [models.data, ws.runId, selected]);

  const model = useMemo(() => models.data?.find((m) => keyOf(m) === selected) ?? null, [models.data, selected]);
  const runs = useMemo(() => {
    const g = new Map<string, TrainedModel[]>();
    models.data?.forEach((m) => g.set(m.run_id, [...(g.get(m.run_id) ?? []), m]));
    return [...g.values()];
  }, [models.data]);

  // Keep values when switching between models of the same run (same schema).
  const [schemaRun, setSchemaRun] = useState<string | null>(null);
  useEffect(() => {
    if (model && model.run_id !== schemaRun) { setValues({}); setErrors({}); setResult(null); setSchemaRun(model.run_id); }
  }, [model, schemaRun]);

  const validate = (): boolean => {
    if (!model) return false;
    const errs: Record<string, string> = {};
    for (const f of model.feature_schema) {
      const v = (values[f.name] ?? "").trim();
      if (!v) { errs[f.name] = "Required."; continue; }
      if (f.type === "numeric") {
        const n = Number(v);
        if (!Number.isFinite(n)) errs[f.name] = "Must be a number.";
        else if (f.is_integer && !Number.isInteger(n)) errs[f.name] = "Must be a whole number.";
      } else if (!f.categories.includes(v)) errs[f.name] = "Choose one of the listed categories.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    if (!model || !validate()) return;
    setBusy(true);
    try {
      const inputs = Object.fromEntries(model.feature_schema.map((f) => [f.name, f.type === "numeric" ? Number(values[f.name]) : values[f.name]]));
      setResult(await api.predict(model.run_id, model.model, inputs));
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setErrors(Object.fromEntries(err.details.filter((d) => d.field).map((d) => [d.field!, d.message ?? "Invalid"])));
      }
      setApiError(err instanceof ApiError ? err.message : "Prediction failed.");
    } finally {
      setBusy(false);
    }
  };

  if (models.loading) return <><PageHeader eyebrow="Price Prediction" title="Estimate a premium price" /><LoadingBlock /></>;
  if (models.error) return <Alert tone="error">{models.error.message}</Alert>;
  if (!models.data?.length || !model) {
    return (
      <>
        <PageHeader eyebrow="Price Prediction" title="Estimate a premium price" />
        <EmptyState title="No trained model yet" description="Predictions use a saved, trained pipeline. Train a model first, and its exact feature schema will drive this form." action={<ButtonLink href="/training">Go to Model Training</ButtonLink>} />
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Price Prediction" title="Estimate a premium price" description="The form below is generated from the selected model's real feature schema. Inputs go through the same preprocessing pipeline that was fitted during training." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <form onSubmit={submit} noValidate className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Model" />
            <label htmlFor="model" className="sr-only">Trained model</label>
            <select id="model" className="input" value={selected} onChange={(e) => setSelected(e.target.value)}>
              {runs.map((group) => (
                <optgroup key={group[0].run_id} label={`${group[0].target} · ${group[0].dataset_name} · ${fmtDate(group[0].trained_at)}`}>
                  {group.map((m) => <option key={keyOf(m)} value={keyOf(m)}>{m.label}{m.is_best ? " (recommended)" : ""} — test MAE {fmtNumber(m.test_metrics.mae)}</option>)}
                </optgroup>
              ))}
            </select>
          </Card>
          <Card>
            <CardHeader title="Feature values" subtitle={`All ${model.feature_schema.length} fields are required — nothing is filled in silently. The target “${model.target}” is not an input.`} />
            <div className="grid gap-4 sm:grid-cols-2">
              {model.feature_schema.map((f) => (
                <FeatureInput key={f.name} f={f} value={values[f.name] ?? ""} error={errors[f.name]}
                  onChange={(v) => { setValues((s) => ({ ...s, [f.name]: v })); setErrors((s) => { const n = { ...s }; delete n[f.name]; return n; }); }} />
              ))}
            </div>
            {apiError && <div className="mt-4"><Alert tone="error">{apiError}</Alert></div>}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <Button type="button" variant="ghost" onClick={() => { setValues({}); setErrors({}); setResult(null); }}>Clear</Button>
              <Button type="submit" loading={busy} className="!px-6">Predict {model.target}</Button>
            </div>
          </Card>
        </form>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="on-dark relative overflow-hidden rounded-2xl border border-maroon-700 bg-gradient-to-br from-ink via-ink-800 to-maroon-900 p-6 text-white shadow-lift" aria-live="polite">
            <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold/20 blur-3xl" />
            <p className="label !text-gold">Estimated {model.target}</p>
            <AnimatePresence mode="wait">
              {result ? (
                <motion.div key={result.prediction} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <p className="mt-3 type-metric-xl">
                    <Counter value={result.prediction} format={(n) => fmtWithUnit(n, result.unit)} />
                  </p>
                  <p className="mt-2 text-sm text-white/70">{result.model_label} · typical error (test MAE) ≈ {fmtWithUnit(result.test_mae, result.unit)}</p>
                  {result.warnings.map((w) => <p key={w} className="mt-3 rounded-lg border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-gold-100">{w}</p>)}
                  <p className="mt-4 border-t border-white/10 pt-3 text-xs text-white/60">{result.disclaimer}</p>
                </motion.div>
              ) : (
                <motion.p key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-sm text-white/60">Fill in every feature and submit to see the model&apos;s estimate.</motion.p>
              )}
            </AnimatePresence>
          </div>
          <Card className="mt-4 !p-4 text-xs text-muted">
            <p className="mb-1 font-semibold text-ink">About this model</p>
            <p>Test MAE {fmtNumber(model.test_metrics.mae)} · RMSE {fmtNumber(model.test_metrics.rmse)} · R² {fmtNumber(model.test_metrics.r2)}</p>
            {model.is_best && <Badge tone="maroon" className="mt-2">Recommended in its run</Badge>}
          </Card>
        </aside>
      </div>
    </>
  );
}

"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { useWorkspace } from "@/lib/workspace";
import { cx, FLAG_LABELS, fmtBytes, fmtDate, fmtNumber } from "@/lib/format";
import type { ColumnProfile, DatasetMeta } from "@/lib/types";
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, LoadingBlock, PageHeader, Stat } from "@/components/ui";
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { TextInput } from "@astryxdesign/core/TextInput";
import { CorrelationHeatmap, Histogram, TopValues } from "@/features/charts";
import { ImportCard, ProcessingCard, Uploader } from "@/features/upload";

function ColumnDetail({ col }: { col: ColumnProfile }) {
  return (
    <motion.div key={col.name} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="type-h4">{col.name}</h3>
        <Badge>{col.inferred_type}</Badge>
        {col.flags.map((f) => <Badge key={f} tone="warning">{FLAG_LABELS[f] ?? f}</Badge>)}
      </div>
      {col.histogram && col.histogram.length > 0 && <Histogram bins={col.histogram} xLabel={col.name} />}
      {col.top_values && col.top_values.length > 0 && <TopValues values={col.top_values} />}
      {col.stats && (
        <dl className="mt-4 grid grid-cols-3 gap-2 text-xs sm:grid-cols-4">
          {(["mean", "std", "min", "q25", "median", "q75", "max", "skew"] as const).map((k) => (
            <div key={k} className="rounded-lg bg-surface-50 px-2.5 py-2"><dt className="text-muted">{k}</dt><dd className="font-mono text-ink">{fmtNumber(col.stats![k])}</dd></div>
          ))}
        </dl>
      )}
    </motion.div>
  );
}

function PreviewTable({ datasetId }: { datasetId: string }) {
  const [page, setPage] = useState(1);
  const { data, loading, error } = useAsync(() => api.preview(datasetId, page), [datasetId, page]);
  if (error) return <Alert tone="error">{error.message}</Alert>;
  return (
    <div>
      <div className="relative overflow-x-auto rounded-xl border border-surface-200 [--container-padding-inline-start:0px] [--container-padding-inline-end:0px]">
        <Table density="compact" hasHover className={cx("[&_:is(th,td):first-child]:pl-3 [&_:is(th,td):last-child]:pr-3 text-xs transition-opacity", loading && "opacity-50")}>
          <TableHeader>
            <TableRow isHeaderRow>
              <TableHeaderCell scope="col" className="text-muted">#</TableHeaderCell>
              {data?.columns.map((c) => <TableHeaderCell key={c} scope="col" className="whitespace-nowrap">{c}</TableHeaderCell>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.rows.map((r, i) => (
              <TableRow key={i}>
                <TableCell className="font-mono text-muted">{(page - 1) * data.page_size + i + 1}</TableCell>
                {data.columns.map((c) => {
                  const v = r[c];
                  return <TableCell key={c} className={cx("max-w-[220px] truncate whitespace-nowrap font-mono", v === null && "text-muted-light")}>{v === null ? "null" : String(v)}</TableCell>;
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!data && loading && <div className="p-4"><LoadingBlock rows={4} /></div>}
      </div>
      {data && (
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>Page {data.page} of {data.total_pages} · {data.total_rows.toLocaleString()} rows</span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="secondary" size="sm" disabled={page >= data.total_pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function DatasetView({ dataset }: { dataset: DatasetMeta }) {
  const { data: profile, loading, error } = useAsync(() => api.profile(dataset.id), [dataset.id]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const col = useMemo(() => profile?.columns.find((c) => c.name === (selected ?? profile.target_candidates[0]?.name ?? profile.columns[0]?.name)), [profile, selected]);

  if (loading) return <LoadingBlock label="Loading profile" rows={4} />;
  if (error || !profile) return <Alert tone="error">{error?.message ?? "Profile unavailable."}</Alert>;
  const cols = profile.columns.filter((c) => c.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Rows" value={profile.n_rows.toLocaleString()} hint={profile.sampled ? `Exact count · charts use a ${profile.sampled.rows.toLocaleString()}-row sample` : dataset.name} />
        <Stat label="Columns" value={profile.n_columns} hint={`${profile.columns.filter((c) => c.inferred_type === "numeric").length} numeric`} />
        <Stat label="Missing cells" value={profile.total_missing.toLocaleString()} hint={`${fmtNumber((100 * profile.total_missing) / (profile.n_rows * profile.n_columns), 2)}% of all cells`} />
        <Stat label={profile.sampled ? "Duplicates (in sample)" : "Duplicate rows"} value={profile.duplicate_rows.toLocaleString()} hint={profile.duplicate_rows ? "Exact duplicates are kept; review if unexpected" : "None found"} />
      </div>

      {profile.notes.length > 0 && <Alert tone="info" title="Processing notes">{profile.notes.map((n) => <p key={n}>{n}</p>)}</Alert>}

      <Card>
        <CardHeader title="Target candidates" subtitle="Numeric, non-identifier columns. You confirm the target on the training page — nothing is assumed." />
        {profile.target_candidates.length === 0 ? (
          <Alert>No numeric column suitable as a regression target was found. A premium price target must be numeric.</Alert>
        ) : (
          <div className="flex flex-wrap gap-2">
            {profile.target_candidates.map((t) => (
              <button key={t.name} onClick={() => setSelected(t.name)} className={cx("rounded-xl border px-3 py-2 text-left text-sm transition hover:border-maroon/40", col?.name === t.name ? "border-maroon bg-maroon-50" : "border-surface-200 bg-white")}>
                <span className="font-semibold">{t.name}</span>
                {t.name_hint && <span className="ml-2 text-xs text-maroon">name suggests “{t.name_hint}”</span>}
              </button>
            ))}
          </div>
        )}
        <div className="mt-4"><ButtonLink href="/training" variant="primary">Configure training →</ButtonLink></div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className="p-0!">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
            <h2 className="type-h3">Schema & quality</h2>
            <TextInput label="Filter columns" isLabelHidden size="sm" width={192} placeholder="Filter columns…" hasClear value={filter} onChange={setFilter} />
          </div>
          <div className="max-h-[520px] overflow-auto [--container-padding-inline-start:0px] [--container-padding-inline-end:0px]">
            <Table hasHover className="[&_:is(th,td):first-child]:pl-5 [&_:is(th,td):last-child]:pr-5">
              <TableHeader>
                <TableRow isHeaderRow>
                  <TableHeaderCell scope="col">Column</TableHeaderCell>
                  <TableHeaderCell scope="col">Type</TableHeaderCell>
                  <TableHeaderCell scope="col" className="text-right">Missing</TableHeaderCell>
                  <TableHeaderCell scope="col" className="text-right">Unique</TableHeaderCell>
                  <TableHeaderCell scope="col">Flags</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cols.map((c) => (
                  <TableRow key={c.name} onClick={() => setSelected(c.name)} className={cx("cursor-pointer", col?.name === c.name && "bg-maroon-50")}>
                    <TableCell className="whitespace-nowrap"><button type="button" className="text-left font-medium text-ink" aria-pressed={col?.name === c.name} onClick={() => setSelected(c.name)}>{c.name}</button></TableCell>
                    <TableCell className="text-muted">{c.inferred_type}</TableCell>
                    <TableCell className={cx("text-right font-mono", c.missing ? "text-maroon" : "text-muted")}>{c.missing ? `${c.missing} (${c.missing_pct}%)` : "0"}</TableCell>
                    <TableCell className="text-right font-mono text-muted">{c.unique.toLocaleString()}</TableCell>
                    <TableCell><div className="flex gap-1 whitespace-nowrap">{c.flags.map((f) => <Badge key={f} tone="warning">{FLAG_LABELS[f] ?? f}</Badge>)}</div></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
        <Card>
          <AnimatePresence mode="wait">{col ? <ColumnDetail col={col} /> : <p className="text-sm text-muted">Select a column.</p>}</AnimatePresence>
        </Card>
      </div>

      {profile.correlations && (
        <Card>
          <CardHeader title="Correlations" subtitle={`Pearson correlation between numeric columns${profile.correlations.truncated ? " (first 20 shown)" : ""}. Correlation is not causation, and it misses non-linear relationships.`} />
          <CorrelationHeatmap columns={profile.correlations.columns} values={profile.correlations.values} />
        </Card>
      )}

      <Card>
        <CardHeader title="Data preview" subtitle="Parsed values exactly as the models will see them." />
        <PreviewTable datasetId={dataset.id} />
      </Card>
    </div>
  );
}

export default function DatasetsPage() {
  const ws = useWorkspace();
  const { data: list, loading, error, reload } = useAsync(() => api.datasets(), []);
  const active = list?.find((d) => d.id === ws.datasetId) ?? list?.[0] ?? null;

  return (
    <>
      <PageHeader eyebrow="Dataset Explorer" title="Understand your data first" description="Upload a file to inspect its schema, data quality and distributions before any modelling decisions are made." />
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <Uploader onUploaded={(d) => { ws.setDatasetId(d.id); reload(); }} />
          <ImportCard onImported={(d) => { ws.setDatasetId(d.id); reload(); }} />
          <Card className="p-4!">
            <p className="label mb-3">Your datasets</p>
            {loading && <LoadingBlock rows={2} />}
            {error && <Alert tone="error">{error.message}</Alert>}
            {list?.length === 0 && <p className="text-sm text-muted">Nothing uploaded yet.</p>}
            <ul className="space-y-1.5">
              {list?.map((d) => (
                <li key={d.id}>
                  <button onClick={() => ws.setDatasetId(d.id)} aria-pressed={active?.id === d.id}
                    className={cx("w-full rounded-xl border px-3 py-2.5 text-left transition", active?.id === d.id ? "border-maroon bg-maroon-50" : "border-transparent hover:bg-surface-50")}>
                    <span className="flex items-center gap-2">
                      <span className="block truncate text-sm font-semibold text-ink">{d.name}</span>
                      {d.status !== "ready" && <Badge tone={d.status === "failed" ? "maroon" : "gold"}>{d.status}</Badge>}
                    </span>
                    <span className="block text-xs text-muted">
                      {d.n_rows !== null ? `${d.n_rows.toLocaleString()} × ${d.n_columns} · ` : ""}{fmtBytes(d.size_bytes)} · {fmtDate(d.uploaded_at)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
        <div className="min-w-0">
          {active?.status === "ready" ? <DatasetView key={active.id} dataset={active} />
            : active ? <ProcessingCard key={active.id} dataset={active} onDone={() => reload()} /> : !loading && (
            <div className="card flex min-h-[320px] flex-col items-center justify-center p-10 text-center">
              <p className="type-h2">No dataset loaded</p>
              <p className="mt-2 max-w-sm text-sm text-muted">Upload a CSV or Excel file to see its columns, inferred types, missing values and distributions.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

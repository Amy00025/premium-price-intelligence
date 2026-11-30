"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, ErrorBar, Legend, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";
import { useReducedMotion } from "framer-motion";
import { fmtAxis, fmtNumber, MODEL_COLORS } from "@/lib/format";
import type { Bin } from "@/lib/types";

const AXIS = { stroke: "#C9CED8", tick: { fill: "#5B6170", fontSize: 11 }, tickLine: false };
const GRID = <CartesianGrid stroke="#EEF0F4" vertical={false} />;

function TooltipBox({ title, rows }: { title?: string; rows: [string, string][] }) {
  return (
    <div className="rounded-xl border border-surface-200 bg-white/95 px-3 py-2 text-xs shadow-lift backdrop-blur-sm">
      {title && <p className="mb-1 font-medium text-ink">{title}</p>}
      {rows.map(([k, v]) => <p key={k} className="text-muted"><span className="text-ink-600">{k}:</span> <span className="type-metric text-ink">{v}</span></p>)}
    </div>
  );
}

export function Histogram({ bins, color = "#8C1D40", height = 220, xLabel }: { bins: Bin[]; color?: string; height?: number; xLabel?: string }) {
  const animate = !useReducedMotion();
  const data = bins.map((b) => ({ ...b, mid: (b.start + b.end) / 2 }));
  return (
    <div style={{ height }} role="img" aria-label={`Histogram${xLabel ? ` of ${xLabel}` : ""} with ${bins.length} bins`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -8 }} barCategoryGap={1}>
          {GRID}
          <XAxis dataKey="mid" className="axis-num" {...AXIS} tickFormatter={fmtAxis} minTickGap={24} />
          <YAxis className="axis-num" {...AXIS} allowDecimals={false} width={48} tickFormatter={fmtAxis} />
          <Tooltip cursor={{ fill: "rgba(140,29,64,.06)" }}
            content={({ active, payload }) => active && payload?.[0] ? (
              <TooltipBox rows={[["Range", `${fmtNumber(payload[0].payload.start)} – ${fmtNumber(payload[0].payload.end)}`], ["Count", String(payload[0].payload.count)]]} />
            ) : null} />
          <Bar dataKey="count" fill={color} radius={[3, 3, 0, 0]} isAnimationActive={animate} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopValues({ values, height = 220 }: { values: { value: string; count: number }[]; height?: number }) {
  const animate = !useReducedMotion();
  return (
    <div style={{ height }} role="img" aria-label="Most frequent values">
      <ResponsiveContainer>
        <BarChart data={values.slice(0, 10)} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
          <XAxis type="number" className="axis-num" {...AXIS} allowDecimals={false} tickFormatter={fmtAxis} />
          <YAxis type="category" dataKey="value" {...AXIS} width={110} tickFormatter={(v: string) => (v.length > 16 ? v.slice(0, 15) + "…" : v)} />
          <Tooltip cursor={{ fill: "rgba(140,29,64,.06)" }} content={({ active, payload }) => active && payload?.[0] ? <TooltipBox title={payload[0].payload.value} rows={[["Count", String(payload[0].payload.count)]]} /> : null} />
          <Bar dataKey="count" fill="#8C1D40" radius={[0, 4, 4, 0]} isAnimationActive={animate} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Diverging maroon ← white → ink heatmap of Pearson correlations. */
export function CorrelationHeatmap({ columns, values }: { columns: string[]; values: (number | null)[][] }) {
  const color = (v: number | null) => {
    if (v === null) return "#F7F8FA";
    const a = Math.min(1, Math.abs(v));
    return v >= 0 ? `rgba(140,29,64,${0.08 + a * 0.85})` : `rgba(69,71,77,${0.08 + a * 0.8})`;
  };
  const short = (s: string) => (s.length > 12 ? s.slice(0, 11) + "…" : s);
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-[3px] text-[11px]">
        <caption className="sr-only">Pearson correlation between numeric columns</caption>
        <thead>
          <tr>
            <th />
            {columns.map((c) => <th key={c} scope="col" title={c} className="h-24 w-10 align-bottom font-medium text-muted"><span className="inline-block origin-bottom-left translate-x-4 -rotate-45 whitespace-nowrap">{short(c)}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {columns.map((r, i) => (
            <tr key={r}>
              <th scope="row" title={r} className="whitespace-nowrap pr-2 text-right font-medium text-muted">{short(r)}</th>
              {values[i].map((v, j) => (
                <td key={j} title={`${r} × ${columns[j]}: ${v === null ? "n/a" : v.toFixed(3)}`}
                  className="h-10 w-10 rounded-md text-center font-mono transition-transform hover:scale-110"
                  style={{ background: color(v), color: v !== null && Math.abs(v) > 0.55 ? "#fff" : "#191919" }}>
                  {v === null ? "" : v.toFixed(2)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MetricBars({ data, metric, height = 220 }: {
  data: { key: string; label: string; value: number | null }[]; metric: string; height?: number;
}) {
  const animate = !useReducedMotion();
  const SHORT: Record<string, string> = { decision_tree: "Tree", gradient_boosting: "Boosting", neural_network: "Neural net", baseline: "Baseline" };
  data = data.map((d) => ({ ...d, short: SHORT[d.key] ?? d.label }));
  return (
    <div style={{ height }} role="img" aria-label={`${metric} by model`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 16, right: 8, bottom: 4, left: -4 }}>
          {GRID}
          <XAxis dataKey="short" {...AXIS} interval={0} tick={{ fill: "#5B6170", fontSize: 11 }} />
          <YAxis className="axis-num" {...AXIS} width={56} tickFormatter={fmtAxis} />
          <Tooltip cursor={{ fill: "rgba(140,29,64,.06)" }} content={({ active, payload }) => active && payload?.[0] ? <TooltipBox title={payload[0].payload.label} rows={[[metric, fmtNumber(payload[0].payload.value, 4)]]} /> : null} />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={animate} animationDuration={800} maxBarSize={64}>
            {data.map((d) => <Cell key={d.key} fill={MODEL_COLORS[d.key] ?? "#8C1D40"} fillOpacity={d.key === "baseline" ? 0.7 : 1} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActualVsPredicted({ series, height = 360, unit }: {
  series: { key: string; label: string; points: { actual: number; predicted: number }[] }[]; height?: number; unit?: string | null;
}) {
  const animate = !useReducedMotion();
  const all = series.flatMap((s) => s.points.flatMap((p) => [p.actual, p.predicted]));
  const lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.04 || 1;
  const domain: [number, number] = [lo - pad, hi + pad];
  return (
    <div style={{ height }} role="img" aria-label="Scatter plot of actual versus predicted values on the test set">
      <ResponsiveContainer>
        <ScatterChart margin={{ top: 8, right: 16, bottom: 24, left: 4 }}>
          <CartesianGrid stroke="#EEF0F4" />
          <XAxis type="number" className="axis-num" dataKey="actual" name="Actual" domain={domain} {...AXIS} tickFormatter={fmtAxis}
            label={{ value: `Actual${unit ? ` (${unit})` : ""}`, position: "insideBottom", offset: -14, fill: "#5B6170", fontSize: 11 }} />
          <YAxis type="number" className="axis-num" dataKey="predicted" name="Predicted" domain={domain} {...AXIS} width={64} tickFormatter={fmtAxis}
            label={{ value: "Predicted", angle: -90, position: "insideLeft", fill: "#5B6170", fontSize: 11 }} />
          <ZAxis range={[18, 18]} />
          <ReferenceLine segment={[{ x: domain[0], y: domain[0] }, { x: domain[1], y: domain[1] }]} stroke="#191919" strokeDasharray="5 5" strokeOpacity={0.5} ifOverflow="extendDomain" />
          <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => active && payload?.[0] ? (
            <TooltipBox rows={[["Actual", fmtNumber(payload[0].payload.actual, 4)], ["Predicted", fmtNumber(payload[0].payload.predicted, 4)]]} />
          ) : null} />
          <Legend verticalAlign="top" height={28} iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => <Scatter key={s.key} name={s.label} data={s.points} fill={MODEL_COLORS[s.key]} fillOpacity={0.55} isAnimationActive={animate} animationDuration={700} />)}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ResidualScatter({ points, color, height = 260 }: { points: { predicted: number; residual: number }[]; color: string; height?: number }) {
  const animate = !useReducedMotion();
  return (
    <div style={{ height }} role="img" aria-label="Residuals versus predicted values">
      <ResponsiveContainer>
        <ScatterChart margin={{ top: 8, right: 16, bottom: 20, left: 4 }}>
          <CartesianGrid stroke="#EEF0F4" />
          <XAxis type="number" className="axis-num" dataKey="predicted" {...AXIS} tickFormatter={fmtAxis} domain={["auto", "auto"]}
            label={{ value: "Predicted", position: "insideBottom", offset: -10, fill: "#5B6170", fontSize: 11 }} />
          <YAxis type="number" className="axis-num" dataKey="residual" {...AXIS} width={60} tickFormatter={fmtAxis}
            label={{ value: "Residual (actual − predicted)", angle: -90, position: "insideLeft", fill: "#5B6170", fontSize: 10, dy: 70 }} />
          <ZAxis range={[16, 16]} />
          <ReferenceLine y={0} stroke="#191919" strokeOpacity={0.5} strokeDasharray="5 5" />
          <Tooltip content={({ active, payload }) => active && payload?.[0] ? <TooltipBox rows={[["Predicted", fmtNumber(payload[0].payload.predicted, 4)], ["Residual", fmtNumber(payload[0].payload.residual, 4)]]} /> : null} />
          <Scatter data={points} fill={color} fillOpacity={0.5} isAnimationActive={animate} animationDuration={700} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ImportanceChart({ rows, color, height }: { rows: { feature: string; importance: number; std?: number }[]; color: string; height?: number }) {
  const animate = !useReducedMotion();
  const data = rows.slice(0, 12).map((r) => ({ ...r, err: r.std ?? 0 }));
  const h = height ?? Math.max(160, data.length * 30 + 30);
  return (
    <div style={{ height: h }} role="img" aria-label="Feature importance">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 8 }}>
          <CartesianGrid stroke="#EEF0F4" horizontal={false} />
          <XAxis type="number" className="axis-num" {...AXIS} tickFormatter={fmtAxis} />
          <YAxis type="category" dataKey="feature" {...AXIS} width={130} tickFormatter={(v: string) => (v.length > 18 ? v.slice(0, 17) + "…" : v)} />
          <Tooltip cursor={{ fill: "rgba(140,29,64,.06)" }} content={({ active, payload }) => active && payload?.[0] ? (
            <TooltipBox title={payload[0].payload.feature} rows={[["Importance", fmtNumber(payload[0].payload.importance, 4)], ...(payload[0].payload.std ? [["± std", fmtNumber(payload[0].payload.std, 4)] as [string, string]] : [])]} />
          ) : null} />
          <Bar dataKey="importance" fill={color} radius={[0, 4, 4, 0]} isAnimationActive={animate} animationDuration={700}>
            <ErrorBar dataKey="err" width={4} stroke="#191919" strokeOpacity={0.4} direction="x" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

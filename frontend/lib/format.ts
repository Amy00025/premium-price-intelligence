export function fmtNumber(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs !== 0 && (abs >= 1e7 || abs < 1e-3)) return v.toExponential(2);
  return v.toLocaleString(undefined, { maximumFractionDigits: abs >= 100 ? 2 : digits });
}

/** Compact, precise-enough axis ticks: 2M, 350K, 12.5, 0.0025 — never a row of misleading zeros. */
export function fmtAxis(v: number): string {
  if (!Number.isFinite(v)) return "";
  if (v === 0) return "0";
  const abs = Math.abs(v);
  if (abs >= 10_000) return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(v);
  return String(Number(v.toPrecision(abs >= 100 ? 4 : 3)));
}

export function fmtWithUnit(v: number | null | undefined, unit: string | null | undefined, digits = 2): string {
  const n = fmtNumber(v, digits);
  return unit && n !== "—" ? `${n} ${unit}` : n;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${+(n / 1024 ** 3).toFixed(2)} GB`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export const MODEL_COLORS: Record<string, string> = {
  decision_tree: "#45474D",
  gradient_boosting: "#8C1D40",
  neural_network: "#B07D00",
  baseline: "#A9AEBA",
};

export const FLAG_LABELS: Record<string, string> = {
  possible_id: "Possible ID",
  possible_date: "Date-like",
  high_cardinality: "High cardinality",
  constant: "Constant",
  mostly_missing: ">40% missing",
};

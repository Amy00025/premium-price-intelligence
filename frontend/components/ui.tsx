"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/format";

type Variant = "primary" | "secondary" | "ghost" | "gold" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-maroon text-white hover:bg-maroon-600 shadow-[0_8px_24px_-10px_rgba(140,29,64,.7)]",
  gold: "bg-gold text-ink hover:bg-gold-300 shadow-glow",
  secondary: "bg-white text-ink border border-surface-300 hover:border-maroon/40 hover:text-maroon",
  ghost: "text-ink hover:bg-surface-100",
  danger: "bg-white text-maroon-600 border border-maroon-100 hover:bg-maroon-50",
};
const base = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition duration-200 ease-out active:scale-[.98] disabled:pointer-events-none disabled:opacity-50";

export function Button({ variant = "primary", className, loading, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button className={cx(base, variants[variant], className)} disabled={loading || rest.disabled} aria-busy={loading || undefined} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "primary", className, children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return <Link href={href} className={cx(base, variants[variant], className)}>{children}</Link>;
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cx("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

export function Card({ className, children, as: As = "section" }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" }) {
  return <As className={cx("card p-5 sm:p-6", className)}>{children}</As>;
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="type-h3 text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <motion.header initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {eyebrow && <p className="label mb-2 text-maroon">{eyebrow}</p>}
        <h1 className="type-h1 text-ink">{title}</h1>
        {description && <p className="mt-2 text-[15px] leading-relaxed text-muted">{description}</p>}
      </div>
      {action}
    </motion.header>
  );
}

type Tone = "neutral" | "maroon" | "gold" | "success" | "warning";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-100 text-ink-600 border-surface-200",
  maroon: "bg-maroon-50 text-maroon-700 border-maroon-100",
  gold: "bg-gold-50 text-gold-700 border-gold-100",
  success: "bg-emerald-50 text-emerald-800 border-emerald-100",
  warning: "bg-amber-50 text-amber-900 border-amber-200",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>{children}</span>;
}

export function Alert({ tone = "warning", title, children }: { tone?: "warning" | "error" | "info"; title?: string; children: ReactNode }) {
  const styles = {
    warning: "border-amber-200 bg-amber-50 text-amber-950",
    error: "border-maroon-100 bg-maroon-50 text-maroon-700",
    info: "border-surface-200 bg-surface-50 text-ink-600",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-xl border px-4 py-3 text-sm", styles)}>
      {title && <p className="mb-0.5 font-medium">{title}</p>}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-maroon to-maroon-700 text-gold shadow-lift" aria-hidden>
        {icon ?? <DataIcon />}
      </div>
      <h2 className="type-h2 text-ink">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden />;
}

export function LoadingBlock({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
    </div>
  );
}

/** Plain numbers ("1,500", "0.38%", 42) render in Plex Mono; words keep the heading face. */
function isNumeric(v: ReactNode): boolean {
  return typeof v === "number" || (typeof v === "string" && /^[\s\d.,%+\-−×]+$/.test(v) && /\d/.test(v));
}

export function Stat({ label, value, hint, accent = false }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className={cx("relative overflow-hidden rounded-2xl border p-5", accent ? "border-maroon-700 bg-gradient-to-br from-maroon to-maroon-900 text-white" : "border-surface-200 bg-white shadow-card")}>
      {accent && <div aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gold/25 blur-2xl" />}
      <p className={cx("label", accent && "!text-gold")}>{label}</p>
      <p className={cx(isNumeric(value) ? "mt-2 type-metric-lg" : "mt-2 font-display text-2xl font-semibold leading-tight tracking-[-0.015em] sm:text-[26px]", accent ? "text-white" : "text-ink")}>{value}</p>
      {hint && <p className={cx("mt-1 text-xs", accent ? "text-white/75" : "text-muted")}>{hint}</p>}
    </div>
  );
}

export function DataIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </svg>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-3 text-xs font-medium text-muted"><span>{label}</span><span className="type-metric">{pct}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <motion.div className="h-full rounded-full bg-gradient-to-r from-maroon via-maroon-400 to-gold" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} />
      </div>
    </div>
  );
}

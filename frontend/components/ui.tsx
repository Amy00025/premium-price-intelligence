"use client";

import { Children, isValidElement, type MouseEventHandler, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Badge as AxBadge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button as AxButton } from "@astryxdesign/core/Button";
import { Card as AxCard } from "@astryxdesign/core/Card";
import { EmptyState as AxEmptyState } from "@astryxdesign/core/EmptyState";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Skeleton as AxSkeleton } from "@astryxdesign/core/Skeleton";
import { Spinner as AxSpinner } from "@astryxdesign/core/Spinner";
import { cx } from "@/lib/format";

/*
 * Shared UI, built on Astryx. The props match the app's earlier hand-rolled components,
 * so pages keep calling <Button variant="gold" size="sm"> etc. and get Astryx underneath.
 */

/** Plain text of a ReactNode, for Astryx's required accessible `label`. */
function textOf(node: ReactNode): string {
  let out = "";
  Children.forEach(node, (c) => {
    if (typeof c === "string" || typeof c === "number") out += c;
    else if (isValidElement<{ children?: ReactNode }>(c)) out += textOf(c.props.children);
  });
  return out.replace(/\s+/g, " ").trim();
}

type Variant = "primary" | "secondary" | "ghost" | "gold" | "danger";
type Size = "sm" | "md" | "lg";
const axVariant = { primary: "primary", secondary: "secondary", ghost: "ghost", danger: "destructive", gold: "primary" } as const;
// Astryx has no gold button; the brand CTA keeps its colours as a utility override (utilities outrank Astryx's layer).
const variantClass: Partial<Record<Variant, string>> = { gold: "bg-gold! text-ink! hover:bg-gold-300! shadow-glow" };

type ButtonProps = {
  variant?: Variant; size?: Size; loading?: boolean; disabled?: boolean; className?: string; children: ReactNode;
  type?: "button" | "submit" | "reset"; onClick?: MouseEventHandler<HTMLButtonElement>; autoFocus?: boolean; "aria-label"?: string;
};

export function Button({ variant = "primary", size = "md", loading, disabled, className, children, autoFocus, "aria-label": ariaLabel, ...rest }: ButtonProps) {
  return (
    <AxButton {...rest} label={ariaLabel ?? textOf(children)} variant={axVariant[variant]} size={size}
      isLoading={loading} isDisabled={disabled} className={cx(variantClass[variant], className)}
      ref={autoFocus ? (el) => el?.focus() : undefined}>
      {children}
    </AxButton>
  );
}

export function ButtonLink({ href, variant = "primary", size = "md", className, children }: { href: string; variant?: Variant; size?: Size; className?: string; children: ReactNode }) {
  // Astryx renders an <a> through the LinkProvider (next/link) when href is set.
  return <AxButton href={href} label={textOf(children)} variant={axVariant[variant]} size={size} className={cx(variantClass[variant], className)}>{children}</AxButton>;
}

export function Spinner({ className }: { className?: string }) {
  return <AxSpinner size="sm" shade="inherit" className={className} />;
}

export function Card({ className, children }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" }) {
  return <AxCard elevation="low" padding={6} className={className}>{children}</AxCard>;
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
const badgeVariant = { neutral: "neutral", maroon: "red", gold: "yellow", success: "success", warning: "warning" } as const;
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <AxBadge variant={badgeVariant[tone]} label={children} className={className} />;
}

export function Alert({ tone = "warning", title, children }: { tone?: "warning" | "error" | "info"; title?: string; children: ReactNode }) {
  // Banner needs a title; a body-only alert shows its text as the title.
  return title ? <Banner status={tone} title={title} description={children} /> : <Banner status={tone} title={children} />;
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <AxCard elevation="low" padding={8}>
      <AxEmptyState title={title} description={description} headingLevel={2} actions={action}
        icon={<span className="grid h-14 w-14 place-items-center rounded-2xl bg-linear-to-br from-maroon to-maroon-700 text-gold shadow-lift">{icon ?? <DataIcon />}</span>} />
    </AxCard>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <AxSkeleton className={className} />;
}

export function LoadingBlock({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => <AxSkeleton key={i} index={i} height={64} width="100%" />)}
    </div>
  );
}

/** Plain numbers ("1,500", "0.38%", 42) render in Plex Mono; words keep the heading face. */
function isNumeric(v: ReactNode): boolean {
  return typeof v === "number" || (typeof v === "string" && /^[\s\d.,%+\-−×]+$/.test(v) && /\d/.test(v));
}

export function Stat({ label, value, hint, accent = false }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className={cx("relative overflow-hidden rounded-2xl border p-5", accent ? "border-maroon-700 bg-linear-to-br from-maroon to-maroon-900 text-white" : "border-surface-200 bg-white shadow-card")}>
      {accent && <div aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gold/25 blur-2xl" />}
      <p className={cx("label", accent && "text-gold!")}>{label}</p>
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
  return <ProgressBar value={Math.round(Math.max(0, Math.min(1, value)) * 100)} max={100} label={label} hasValueLabel />;
}

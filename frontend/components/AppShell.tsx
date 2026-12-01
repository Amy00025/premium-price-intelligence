"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useState, type ReactNode } from "react";
import { cx } from "@/lib/format";

export const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/datasets", label: "Dataset Explorer" },
  { href: "/training", label: "Model Training" },
  { href: "/compare", label: "Model Comparison" },
  { href: "/predict", label: "Price Prediction" },
  { href: "/about", label: "Methodology" },
];

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link href="/" className="group flex items-center gap-2.5" aria-label="Premium Price Intelligence home">
      <span aria-hidden className="relative grid h-8 w-8 place-items-center rounded-lg bg-linear-to-br from-maroon to-maroon-900 shadow-[0_0_0_1px_rgba(255,198,39,.35)]">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFC627" strokeWidth="2.4" strokeLinecap="round"><path d="M4 18 10 11l4 4 6-9" /></svg>
      </span>
      <span className={cx("font-display text-[15px] font-bold tracking-[-0.01em]", dark ? "text-white" : "text-ink")}>
        Premium Price <span className={dark ? "text-gold" : "text-maroon"}>Intelligence</span>
      </span>
    </Link>
  );
}

export function AppShell({ children, authEnabled = false }: { children: ReactNode; authEnabled?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-surface-200/80 bg-white/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {NAV.map((n) => {
                const active = path === n.href;
                return (
                  <li key={n.href} className="relative">
                    <Link href={n.href} aria-current={active ? "page" : undefined}
                      className={cx("relative z-10 block rounded-lg px-3 py-2 text-sm font-medium transition-colors", active ? "text-maroon" : "text-muted hover:text-ink")}>
                      {n.label}
                    </Link>
                    {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg bg-maroon-50" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
                  </li>
                );
              })}
            </ul>
          </nav>
          {authEnabled && (
            <form action="/auth/logout" method="post" className="hidden lg:block">
              <button type="submit" className="rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-100 hover:text-ink">Sign out</button>
            </form>
          )}
          <button className="rounded-lg p-2 text-ink hover:bg-surface-100 lg:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label="Toggle navigation" onClick={() => setOpen((o) => !o)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
        <AnimatePresence>
          {open && (
            <motion.nav id="mobile-nav" aria-label="Main" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-surface-200 bg-white lg:hidden">
              <ul className="px-4 py-2">
                {NAV.map((n) => (
                  <li key={n.href}>
                    <Link href={n.href} onClick={() => setOpen(false)} aria-current={path === n.href ? "page" : undefined}
                      className={cx("block rounded-lg px-3 py-2.5 text-sm font-medium", path === n.href ? "bg-maroon-50 text-maroon" : "text-ink hover:bg-surface-100")}>
                      {n.label}
                    </Link>
                  </li>
                ))}
                {authEnabled && (
                  <li>
                    <form action="/auth/logout" method="post">
                      <button type="submit" className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-muted hover:bg-surface-100 hover:text-ink">Sign out</button>
                    </form>
                  </li>
                )}
              </ul>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 pb-20 pt-8 sm:px-6 sm:pt-10">
        <motion.div key={path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          {children}
        </motion.div>
      </main>
      <footer className="border-t border-surface-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-6 text-xs text-muted sm:px-6">
          <span>Premium Price Intelligence · predictions are model estimates, not guaranteed prices.</span>
          <span>Colour palette inspired by ASU. Not affiliated with or endorsed by Arizona State University.</span>
        </div>
      </footer>
    </div>
  );
}

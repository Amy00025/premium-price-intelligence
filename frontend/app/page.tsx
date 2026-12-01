"use client";

import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { Logo } from "@/components/AppShell";
import { Counter, Rise, SplitReveal, Stagger, Tilt } from "@/components/motion";
import { ButtonLink } from "@/components/ui";
import ZipRoute from "@/components/ZipRoute";

const TEAM = "Team Delta Y";

const MODELS = [
  { n: "01", t: "Decision Tree", d: "A single tree of if/then splits. The most transparent model — easy to read, but it can overfit without depth limits." },
  { n: "02", t: "Gradient Boosting", d: "Hundreds of shallow trees, each correcting the errors of the last. Usually the strongest choice for tabular data." },
  { n: "03", t: "Neural Network", d: "A feed-forward network on scaled inputs. Flexible enough to learn smooth interactions, but it needs more data." },
];

const STEPS = [
  { t: "Upload your data", d: "Bring a CSV or Excel file up to 5 GB. Every column is profiled: types, missing values, distributions and correlations." },
  { t: "Confirm the target", d: "Choose the price column and the features. Identifiers, dates and likely leakage are flagged, each with a reason." },
  { t: "Train three models", d: "Decision Tree, Gradient Boosting and a Neural Network share one reproducible split. Preprocessing is fitted on training data only." },
  { t: "Compare & predict", d: "Held-out MAE, RMSE and R² against a baseline — then estimate prices from a form built from your real columns." },
];

// Product facts only — never sample results.
const FACTS = [
  { value: 3, unit: "", label: "model families trained side by side" },
  { value: 5, unit: "GB", label: "maximum dataset size" },
  { value: 1, unit: "", label: "shared held-out test split for a fair comparison" },
  { value: 0, unit: "", label: "invented metrics — everything comes from your data" },
];

const whole = (n: number) => String(Math.round(n));

function HowItWorks() {
  const ref = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.75", "end 0.6"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.4 });
  const droneTop = useTransform(progress, [0, 1], ["0%", "100%"]);

  return (
    <section id="how" aria-labelledby="how-h" className="scroll-mt-10 border-t border-white/10 bg-ink-800">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-24 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:py-32">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <p className="label text-gold!">How it works</p>
          <SplitReveal id="how-h" trigger="inView" className="mt-4 type-h1 text-4xl! sm:text-5xl!"
            lines={["From raw file", "to honest", "estimate."]} lineClassName={(i) => (i === 2 ? "text-gold" : undefined)} />
          <p className="mt-6 max-w-md text-white/65">Four steps, one route. Each stage hands the next exactly what it needs — and nothing it shouldn&apos;t see.</p>
        </div>

        <ol ref={ref} className="relative space-y-6 pl-12 sm:pl-16">
          {/* the "line": faint track + gold fill that follows your scroll, with a mini drone riding it */}
          <span aria-hidden className="absolute left-[15px] top-2 h-[calc(100%-1rem)] w-px bg-white/10 sm:left-[23px]" />
          <motion.span aria-hidden style={{ scaleY: reduce ? 1 : progress }}
            className="absolute left-[15px] top-2 h-[calc(100%-1rem)] w-px origin-top bg-linear-to-b from-gold to-maroon-300 sm:left-[23px]" />
          {!reduce && (
            <motion.span aria-hidden style={{ top: droneTop }} className="absolute left-[15px] ml-[-11px] -mt-2 sm:left-[23px]">
              <svg width="22" height="16" viewBox="-14 -14 28 22">
                <path d="M -11 -9 L -5 -3 M 11 -9 L 5 -3" stroke="#C9CED8" strokeWidth={1.6} strokeLinecap="round" />
                <ellipse cx={-11} cy={-10} rx={6} ry={1.4} fill="#FFC627" opacity={0.7} />
                <ellipse cx={11} cy={-10} rx={6} ry={1.4} fill="#FFC627" opacity={0.7} />
                <rect x={-8} y={-5} width={16} height={8} rx={4} fill="#8C1D40" stroke="#FFC627" strokeOpacity={0.8} />
              </svg>
            </motion.span>
          )}
          {STEPS.map((s, i) => (
            <motion.li key={s.t} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.6, delay: 0.05 }} className="glass-dark relative p-6 sm:p-7">
              <span aria-hidden className="absolute left-[-38px] top-7 grid h-6 w-6 place-items-center rounded-full border border-gold/50 bg-ink-800 font-mono text-[11px] text-gold sm:left-[-52px]">
                {i + 1}
              </span>
              <h3 className="type-h3"><span className="sr-only">Step {i + 1}: </span>{s.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/65">{s.d}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default function Landing() {
  const reduce = useReducedMotion();
  return (
    <div className="on-dark min-h-screen bg-ink text-white">
      {/* ---------------- Hero ---------------- */}
      <section className="relative isolate overflow-hidden">
        <div aria-hidden className="grid-bg absolute inset-0 -z-10 mask-[radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div aria-hidden className="absolute -left-40 top-20 -z-10 h-[520px] w-[520px] rounded-full bg-maroon/35 blur-[140px]" />
        <div aria-hidden className="absolute -right-24 bottom-0 -z-10 h-[360px] w-[360px] rounded-full bg-gold/10 blur-[120px]" />

        <header className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Logo dark />
          <nav aria-label="Primary" className="flex items-center gap-1 text-sm">
            <a href="#how" className="hidden rounded-lg px-3 py-2 text-white/70 transition hover:text-white sm:block">How it works</a>
            <a href="/about" className="hidden rounded-lg px-3 py-2 text-white/70 transition hover:text-white sm:block">Methodology</a>
            <ButtonLink href="/login" variant="secondary" size="sm"
              className="ml-2 border! border-white/20! bg-transparent! text-white! hover:border-gold/50! hover:bg-white/5!">Log in</ButtonLink>
            <ButtonLink href="/dashboard" variant="gold" size="sm" className="ml-2">Open app</ButtonLink>
          </nav>
        </header>

        <div className="mx-auto grid max-w-7xl items-center gap-6 px-4 pb-20 pt-8 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:gap-10 lg:pb-28 lg:pt-14">
          <div>
            <Stagger>
              <Rise>
                <p className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-xs font-medium uppercase tracking-widest text-gold">
                  <span className="font-mono normal-case tracking-normal" aria-hidden>Δy</span>
                  <span className="h-3 w-px bg-gold/40" aria-hidden />
                  {TEAM} · Price intelligence
                </p>
              </Rise>
            </Stagger>
            <SplitReveal as="h1" className="mt-6 type-hero" delay={0.15}
              lines={["Predict premium", "prices from", "your own data."]}
              lineClassName={(i) => (i === 2 ? "bg-linear-to-r from-gold via-gold-300 to-white bg-clip-text text-transparent" : undefined)} />
            <Stagger>
              <Rise>
                <p className="mt-6 max-w-xl type-lead text-white/70">
                  Explore a dataset, train three model families on one fair split, compare them honestly on held-out data,
                  and estimate new prices with the exact pipeline that was evaluated.
                </p>
              </Rise>
              <Rise className="mt-9 flex flex-wrap gap-3">
                <ButtonLink href="/dashboard" variant="gold" size="lg" className="h-12! px-6! text-[15px]!">Explore Dashboard →</ButtonLink>
                <ButtonLink href="#how" variant="secondary" size="lg" className="h-12! px-6! text-[15px]! border! border-white/15! bg-transparent! text-white! hover:border-gold/50! hover:bg-white/5!">How It Works</ButtonLink>
              </Rise>
            </Stagger>
          </div>

          <motion.div initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.3 }}
            className="relative mx-auto w-full max-w-[640px]">
            <ZipRoute className="h-auto w-full" />
          </motion.div>
        </div>
      </section>

      {/* ---------------- Statement + facts ---------------- */}
      <section aria-labelledby="facts-h" className="border-t border-white/10 bg-ink">
        <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
          <SplitReveal id="facts-h" trigger="inView" className="type-hero text-5xl! sm:text-6xl! lg:text-7xl!"
            lines={["Data in.", "Price out.", "Nothing invented."]} lineClassName={(i) => (i === 2 ? "text-white/40" : undefined)} />
          <dl className="mt-16 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            {FACTS.map((f, i) => (
              <motion.div key={f.label} initial={reduce ? false : { opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: i * 0.08 }}
                className="bg-ink p-7">
                <dt className="sr-only">{f.label}</dt>
                <dd>
                  <span className="type-metric-xl text-gold"><Counter value={f.value} format={whole} /></span>
                  {f.unit && <span className="ml-2 font-mono text-xl text-gold/70">{f.unit}</span>}
                  <p className="mt-4 text-sm leading-relaxed text-white/60">{f.label}</p>
                </dd>
              </motion.div>
            ))}
          </dl>
        </div>
      </section>

      {/* ---------------- How it works (scroll-linked route) ---------------- */}
      <HowItWorks />

      {/* ---------------- Models ---------------- */}
      <section aria-labelledby="models-h" className="border-t border-white/10 bg-linear-to-b from-ink-800 to-ink">
        <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6">
          <p className="label text-gold!">Three model families</p>
          <SplitReveal id="models-h" trigger="inView" className="mt-4 max-w-3xl type-h1" lines={["Different strengths,", "one fair comparison."]} />
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {MODELS.map((m, i) => (
              <motion.div key={m.t} initial={reduce ? false : { opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ delay: i * 0.08 }}>
                <Tilt className="glass-dark h-full p-6 transition-colors hover:border-gold/30">
                  <span className="font-mono text-xs text-gold">{m.n}</span>
                  <h3 className="mt-3 type-h2">{m.t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-white/65">{m.d}</p>
                </Tilt>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Closing call to action ---------------- */}
      <section aria-labelledby="cta-h" className="relative isolate overflow-hidden border-t border-white/10 bg-ink">
        <div aria-hidden className="absolute left-1/2 top-1/2 -z-10 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-maroon/30 blur-[140px]" />
        <div className="mx-auto max-w-7xl px-4 py-24 text-center sm:px-6 lg:py-32">
          <SplitReveal id="cta-h" trigger="inView" className="type-hero text-5xl! sm:text-6xl!" lines={["Ready when", "your data is."]}
            lineClassName={(i) => (i === 1 ? "text-gold" : undefined)} />
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/datasets" variant="gold" size="lg" className="h-12! px-6! text-[15px]!">Upload a dataset</ButtonLink>
            <ButtonLink href="/about" variant="secondary" size="lg" className="h-12! px-6! text-[15px]! border! border-white/15! bg-transparent! text-white! hover:border-gold/50! hover:bg-white/5!">Read the methodology</ButtonLink>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-ink">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-xs text-white/50 sm:px-6">
          <p>
            <span className="font-display text-sm font-semibold text-white/80">Built by {TEAM}</span>
            <span className="mx-2" aria-hidden>·</span>Premium Price Intelligence
          </p>
          <p>Colour palette inspired by Arizona State University; not affiliated with or endorsed by ASU. Predictions are model estimates, not guaranteed prices.</p>
        </div>
      </footer>
    </div>
  );
}

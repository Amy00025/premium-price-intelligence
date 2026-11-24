"use client";

import { MotionConfig as FMConfig, animate, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { createElement, useEffect, useRef, useState, type ReactNode } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;

/** Honours the OS "reduce motion" setting for every framer-motion animation. */
export function MotionConfig({ children }: { children: ReactNode }) {
  return <FMConfig reducedMotion="user" transition={{ ease: EASE, duration: 0.5 }}>{children}</FMConfig>;
}

export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};
export const rise = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div variants={stagger} initial={reduce ? false : "hidden"} animate="show" className={className}>
      {children}
    </motion.div>
  );
}

export function Rise({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div variants={rise} className={className}>{children}</motion.div>;
}

/** Counts up to a value once it scrolls into view. Static under reduced motion. */
export function Counter({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(() => format(reduce ? value : 0));

  useEffect(() => {
    if (!inView) return;
    if (reduce) { setDisplay(format(value)); return; }
    const controls = animate(0, value, { duration: 1.1, ease: EASE, onUpdate: (v) => setDisplay(format(v)) });
    return () => controls.stop();
  }, [inView, value, reduce, format]);

  return <span ref={ref} className="type-metric">{display}</span>;
}

/** Gentle 3D tilt on pointer hover. Disabled for reduced motion and touch. */
export function Tilt({ children, className, max = 5 }: { children: ReactNode; className?: string; max?: number }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0.5);
  const y = useMotionValue(0.5);
  const rx = useSpring(useTransform(y, [0, 1], [max, -max]), { stiffness: 200, damping: 20 });
  const ry = useSpring(useTransform(x, [0, 1], [-max, max]), { stiffness: 200, damping: 20 });
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      whileHover={{ y: -3 }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width);
        y.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => { x.set(0.5); y.set(0.5); }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Big statement headings that reveal line by line: each line slides up from behind a mask.
 * `trigger="inView"` waits until the heading scrolls into view. Reduced motion → no movement.
 */
export function SplitReveal({ lines, as = "h2", className, lineClassName, trigger = "mount", delay = 0, id }: {
  lines: ReactNode[]; as?: "h1" | "h2" | "h3" | "p"; className?: string; lineClassName?: (i: number) => string | undefined;
  trigger?: "mount" | "inView"; delay?: number; id?: string;
}) {
  const reduce = useReducedMotion();
  if (reduce) {
    // Reduced motion: plain, immediately visible text — no fade, no slide.
    return createElement(as, { className, id }, lines.map((line, i) => (
      <span key={i} className={`block pb-[0.08em] ${lineClassName?.(i) ?? ""}`}>{line}</span>
    )));
  }
  const animateProps = trigger === "mount"
    ? { initial: "hidden", animate: "show" }
    : { initial: "hidden", whileInView: "show", viewport: { once: true, margin: "-80px" } };
  return createElement(as, { className, id },
    lines.map((line, i) => (
      <span key={i} className="block overflow-hidden pb-[0.08em]">
        <motion.span
          className={`block ${lineClassName?.(i) ?? ""}`}
          variants={{ hidden: { y: "105%" }, show: { y: 0 } }}
          transition={{ duration: 0.8, ease: EASE, delay: delay + i * 0.09 }}
          {...animateProps}
        >
          {line}
        </motion.span>
      </span>
    )),
  );
}

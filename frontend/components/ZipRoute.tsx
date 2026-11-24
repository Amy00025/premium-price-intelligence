"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Hero "zip" scene (original artwork): a small delivery drone flies a route from
 * "Your data" to "Estimate", lowers a package on a tether, and a ŷ marker appears —
 * the app's journey from raw records to a price estimate.
 *
 * One requestAnimationFrame timeline drives everything through refs (no React
 * re-renders per frame). It pauses off-screen, and reduced-motion users get the
 * finished scene as a still image. No numbers are shown — the marker is symbolic.
 */

const W = 640;
const H = 520;
const ROUTE = "M 92 372 C 170 120, 330 70, 452 150 S 560 250, 548 268";
const LOOP = 8.2; // seconds
const START = { x: 92, y: 372 };
const END = { x: 548, y: 268 };
const DROP = 100; // tether length: package bottom lands on the ground marker (END.y + 86)

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // easeInOutCubic
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

function Drone() {
  // Original quad-rotor design in the app palette.
  return (
    <g>
      <g className="zip-rotor" style={{ transformOrigin: "center" }}><ellipse cx={-22} cy={-12} rx={13} ry={2.4} fill="#FFC627" opacity={0.55} /></g>
      <g className="zip-rotor" style={{ transformOrigin: "center", animationDelay: "-0.06s" }}><ellipse cx={22} cy={-12} rx={13} ry={2.4} fill="#FFC627" opacity={0.55} /></g>
      <path d="M -22 -10 L -8 -2 M 22 -10 L 8 -2" stroke="#C9CED8" strokeWidth={2} strokeLinecap="round" />
      <rect x={-14} y={-6} width={28} height={12} rx={6} fill="#8C1D40" stroke="#FFC627" strokeOpacity={0.7} strokeWidth={1} />
      <rect x={-8} y={-1.5} width={16} height={3} rx={1.5} fill="#FFC627" />
      <circle className="zip-beacon" cx={0} cy={8} r={2} fill="#FFC627" />
    </g>
  );
}

export default function ZipRoute({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const root = useRef<SVGSVGElement>(null);
  const route = useRef<SVGPathElement>(null);
  const trail = useRef<SVGPathElement>(null);
  const drone = useRef<SVGGElement>(null);
  const tether = useRef<SVGLineElement>(null);
  const pkg = useRef<SVGGElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const tag = useRef<SVGGElement>(null);
  const bars = useRef<SVGGElement>(null);

  useEffect(() => {
    const path = route.current;
    if (!path) return;
    const len = path.getTotalLength();
    trail.current?.setAttribute("stroke-dasharray", `${len}`);

    const draw = (t: number) => {
      // 0–0.6 appear · 0.6–3.6 fly · 3.6–4.5 lower · 4.5–5.0 land · 5.0–6.0 depart · 7.6–8.2 reset
      const fly = ease(seg(t, 0.6, 3.6));
      const p = path.getPointAtLength(fly * len);
      const ahead = path.getPointAtLength(Math.min(len, fly * len + 2));
      const tilt = fly > 0 && fly < 1 ? clamp((ahead.x - p.x) * 4, -10, 10) : 0;

      const lower = ease(seg(t, 3.6, 4.5));
      const lift = ease(seg(t, 5.0, 6.0));
      const appear = seg(t, 0, 0.6);
      const reset = 1 - seg(t, 7.6, 8.2);
      const droneY = p.y - 34 - lift * 120;
      const droneOpacity = Math.min(appear, 1 - lift) * reset;

      drone.current?.setAttribute("transform", `translate(${p.x} ${droneY}) rotate(${tilt})`);
      drone.current?.setAttribute("opacity", `${droneOpacity}`);
      trail.current?.setAttribute("stroke-dashoffset", `${len * (1 - fly)}`);
      trail.current?.setAttribute("opacity", `${reset}`);

      // Package rides under the drone, is lowered on the tether, then stays on the ground.
      const released = t >= 5.0;
      const pkgX = released ? END.x : p.x;
      const pkgY = released ? END.y - 34 + 12 + DROP : droneY + 12 + lower * DROP;
      pkg.current?.setAttribute("transform", `translate(${pkgX} ${pkgY})`);
      pkg.current?.setAttribute("opacity", `${Math.min(appear, 1) * reset}`);
      const tetherOn = t >= 3.6 && t < 5.6;
      tether.current?.setAttribute("x1", `${p.x}`);
      tether.current?.setAttribute("y1", `${droneY + 8}`);
      tether.current?.setAttribute("x2", `${pkgX}`);
      tether.current?.setAttribute("y2", `${pkgY - 6}`);
      tether.current?.setAttribute("opacity", tetherOn ? `${1 - seg(t, 5.0, 5.6)}` : "0");

      // Touchdown: ring pulse, bars grow, ŷ marker rises.
      const land = seg(t, 4.5, 5.3);
      ring.current?.setAttribute("r", `${8 + land * 46}`);
      ring.current?.setAttribute("opacity", `${land > 0 && land < 1 ? 0.8 * (1 - land) : 0}`);
      const grow = ease(seg(t, 4.6, 5.4)) * reset;
      bars.current?.setAttribute("transform", `translate(${END.x + 38} ${END.y + 92}) scale(1 ${Math.max(0.001, grow)})`);
      const tagIn = ease(seg(t, 5.0, 5.7)) * reset;
      tag.current?.setAttribute("transform", `translate(${END.x} ${END.y + 50 - 26 * tagIn})`);
      tag.current?.setAttribute("opacity", `${tagIn}`);
    };

    if (reduce) {
      draw(5.95); // finished scene, drone still visible above the drop point
      drone.current?.setAttribute("opacity", "1");
      drone.current?.setAttribute("transform", `translate(${END.x} ${END.y - 64})`);
      return;
    }

    let raf = 0;
    let visible = true;
    let last = performance.now();
    let clock = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (visible) {
        clock = (clock + dt) % LOOP;
        draw(clock);
      }
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.05 });
    if (root.current) io.observe(root.current);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [reduce]);

  return (
    <svg ref={root} viewBox={`0 0 ${W} ${H}`} className={className} role="img"
      aria-label="Illustration: a delivery drone carries a package along a route from your data to a price estimate">
      <defs>
        <linearGradient id="zip-trail" x1="0" x2="1">
          <stop offset="0%" stopColor="#FFC627" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#FFC627" />
        </linearGradient>
        <radialGradient id="zip-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#8C1D40" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#8C1D40" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="zip-floor" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.07" />
        </linearGradient>
        {/* Soft vignette so the ground dissolves into the page instead of ending in a box. */}
        <radialGradient id="zip-fade-g" cx="50%" cy="78%" r="58%">
          <stop offset="35%" stopColor="#fff" />
          <stop offset="100%" stopColor="#000" />
        </radialGradient>
        <mask id="zip-fade" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          <rect x={0} y={0} width={W} height={H} fill="url(#zip-fade-g)" />
        </mask>
      </defs>

      {/* ground: perspective grid, faded at the edges */}
      <g opacity={0.9} mask="url(#zip-fade)">
        <path d={`M 0 ${H - 150} L ${W} ${H - 150} L ${W} ${H} L 0 ${H} Z`} fill="url(#zip-floor)" />
        {Array.from({ length: 7 }).map((_, i) => {
          const y = H - 150 + Math.pow(i / 6, 1.7) * 150;
          return <line key={`h${i}`} x1={0} x2={W} y1={y} y2={y} stroke="#fff" strokeOpacity={0.05 + i * 0.012} />;
        })}
        {Array.from({ length: 13 }).map((_, i) => {
          const x = (i / 12) * W;
          return <line key={`v${i}`} x1={W / 2 + (x - W / 2) * 0.35} y1={H - 150} x2={x} y2={H} stroke="#fff" strokeOpacity={0.06} />;
        })}
      </g>
      <ellipse cx={END.x} cy={END.y + 70} rx={150} ry={60} fill="url(#zip-glow)" />

      {/* origin: "Your data" (stacked rows) */}
      <g transform={`translate(${START.x} ${START.y})`}>
        <ellipse cx={0} cy={22} rx={42} ry={10} fill="#000" opacity={0.35} />
        {[0, 1, 2].map((i) => (
          <rect key={i} x={-26} y={-4 + i * 9 - 18} width={52} height={7} rx={2} fill="#2E2F33" stroke="#FFC627" strokeOpacity={0.35 + i * 0.15} />
        ))}
        <text x={0} y={46} textAnchor="middle" className="fill-white/70" style={{ font: "500 12px var(--font-sans)", letterSpacing: "0.08em" }}>YOUR DATA</text>
      </g>

      {/* route: faint dashed path + gold trail that draws behind the drone */}
      <path ref={route} d={ROUTE} fill="none" stroke="#fff" strokeOpacity={0.18} strokeWidth={1.5} strokeDasharray="3 7" />
      <path ref={trail} d={ROUTE} fill="none" stroke="url(#zip-trail)" strokeWidth={2.5} strokeLinecap="round" />

      {/* destination: "Estimate" (bars grow on touchdown) */}
      <g>
        <ellipse cx={END.x} cy={END.y + 88} rx={58} ry={12} fill="#000" opacity={0.35} />
        <circle cx={END.x} cy={END.y + 86} r={20} fill="none" stroke="#FFC627" strokeOpacity={0.5} strokeDasharray="2 4" />
        <circle ref={ring} cx={END.x} cy={END.y + 86} r={8} fill="none" stroke="#FFC627" strokeWidth={1.5} opacity={0} />
        <g ref={bars} transform={`translate(${END.x + 38} ${END.y + 92}) scale(1 0.001)`}>
          {[18, 30, 24, 40].map((h, i) => <rect key={i} x={i * 9} y={-h} width={6} height={h} rx={1.5} fill={i === 3 ? "#FFC627" : "#8C1D40"} />)}
        </g>
        <text x={END.x} y={END.y + 124} textAnchor="middle" className="fill-white/70" style={{ font: "500 12px var(--font-sans)", letterSpacing: "0.08em" }}>ESTIMATE</text>
      </g>

      {/* ŷ marker — symbolic, never a made-up number */}
      <g ref={tag} opacity={0} transform={`translate(${END.x} ${END.y})`}>
        <rect x={-30} y={-24} width={60} height={30} rx={8} fill="#FFC627" />
        <path d="M -5 6 L 0 12 L 5 6 Z" fill="#FFC627" />
        <text x={0} y={-3} textAnchor="middle" fill="#191919" style={{ font: "500 17px var(--font-mono)" }}>ŷ</text>
      </g>

      <line ref={tether} stroke="#FFC627" strokeOpacity={0.85} strokeWidth={1.2} strokeDasharray="2 2" opacity={0} />
      <g ref={pkg} opacity={0}>
        <rect x={-9} y={-6} width={18} height={14} rx={2.5} fill="#FFC627" />
        <path d="M -9 -1 L 9 -1 M 0 -6 L 0 8" stroke="#8C1D40" strokeWidth={1.5} />
      </g>
      <g ref={drone} opacity={0}><Drone /></g>
    </svg>
  );
}

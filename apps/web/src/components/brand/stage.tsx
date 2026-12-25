"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Reveal } from "../motion/reveal";
import { usePrefersReducedMotion, hasWebGL } from "../domain/route-player";

const SmokeYard = dynamic(() => import("./smoke-yard"), { ssr: false, loading: () => null });

/** Static stand-in for the 3D scene: same crates, same lamp, no WebGL needed. */
function YardSvg() {
  const crates = [[40, 250, 70, 60], [130, 220, 70, 90], [220, 240, 70, 70], [310, 200, 70, 110], [400, 235, 70, 75], [490, 255, 70, 55]];
  return (
    <svg aria-hidden viewBox="0 0 600 340" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
      <defs>
        <radialGradient id="lamp" cx="50%" cy="0%" r="75%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" /><stop offset="100%" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="600" height="340" fill="#08090a" />
      <polygon points="300,0 120,330 480,330" fill="url(#lamp)" />
      {crates.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill="#2c3335" stroke="#1e2325" />)}
      {[0, 1, 2].map((i) => <rect key={i} x={140 + i * 130} y={310 - i * 6} width={60 - i * 8} height="3" fill="#d5dad9" opacity="0.8" />)}
      <circle cx="300" cy="6" r="5" fill="#ffffff" />
    </svg>
  );
}

const STEPS = [
  { n: "01", t: "Load the orders", d: "Orders and vehicles go in with whole-kilogram weights. Bad data is flagged, not guessed." },
  { n: "02", t: "Confirm the plan", d: "CAVA suggests loads that never pass a vehicle's limit. A coordinator confirms every plan." },
  { n: "03", t: "Re-plan on breakdown", d: "Delivered work stays delivered. What cannot fit is shown, never forced in." },
];

function Ledger() {
  const wrap = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const el = wrap.current;
    if (!el || reduced || el.scrollHeight <= el.clientHeight + 1) return; // Lenis only when the list really overflows
    let lenis: { destroy: () => void; raf: (t: number) => void } | null = null;
    let raf = 0, dead = false;
    void import("lenis").then(({ default: Lenis }) => {
      if (dead) return;
      lenis = new Lenis({ wrapper: el, content: el.firstElementChild as HTMLElement, smoothWheel: true });
      const loop = (t: number) => { lenis?.raf(t); raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
    });
    return () => { dead = true; cancelAnimationFrame(raf); lenis?.destroy(); };
  }, [reduced]);
  return (
    <div ref={wrap} className="max-h-[40dvh] overflow-y-auto pr-2" tabIndex={0} aria-label="How a day with CAVA works">
      <ol className="flex flex-col gap-5">
        {STEPS.map((s, i) => (
          <Reveal as="li" key={s.n} index={i + 3} className="flex gap-4">
            <span className="font-display text-[36px] leading-9 text-smoke">{s.n}</span>
            <div><h3 className="text-[24px] leading-7">{s.t}</h3><p className="text-[14px] text-fog">{s.d}</p></div>
          </Reveal>
        ))}
      </ol>
    </div>
  );
}

export function BrandStage() {
  const reduced = usePrefersReducedMotion();
  const [wide, setWide] = useState(false);
  const [mount3d, setMount3d] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setWide(mq.matches);
    const f = () => setWide(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  useEffect(() => {
    // Load Three.js only after the form is interactive, on desktop, with WebGL, without reduced motion.
    if (!wide || reduced || !hasWebGL()) { setMount3d(false); return; }
    const id = window.setTimeout(() => setMount3d(true), 800);
    return () => window.clearTimeout(id);
  }, [wide, reduced]);

  return (
    <div className="relative isolate flex min-h-[220px] flex-1 flex-col justify-between overflow-hidden bg-ink p-8 lg:p-14">
      <div className="absolute inset-0 -z-10"><YardSvg />{mount3d ? <SmokeYard /> : null}{!reduced ? <div aria-hidden className="fog-layer" /> : null}</div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/80 via-transparent to-ink/90" />
      <div>
        <p className="font-display text-[24px] tracking-[0.2em]">CAVA</p>
        <Reveal as="h1" className="mt-6 max-w-[14ch] text-[48px] leading-[48px] lg:text-[64px] lg:leading-[60px]">Plan the load.</Reveal>
        <Reveal as="h2" index={1} className="max-w-[14ch] text-[48px] leading-[48px] text-fog lg:text-[64px] lg:leading-[60px]">Keep the day honest.</Reveal>
      </div>
      <div className="mt-8 hidden md:block"><Ledger /></div>
    </div>
  );
}

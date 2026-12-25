"use client";

import { createElement, useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tag = "h1" | "h2" | "h3" | "p" | "div" | "span" | "li";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Text reveal (docs/design.md section 11): blur 6px -> 0, translate 10px -> 0, opacity 0 -> 1, 480ms,
 * 60ms stagger (index capped at 8). Runs once per mount. Content stays visible without JS
 * and is shown instantly under prefers-reduced-motion.
 */
export function Reveal({ as = "div", index = 0, className, children, ...rest }: { as?: Tag; index?: number; className?: string; children: ReactNode } & Record<string, unknown>) {
  const ref = useRef<HTMLElement | null>(null);
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") {
      el.dataset.revealed = "true";
      return;
    }
    el.dataset.armed = "true";
    let raf = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          raf = requestAnimationFrame(() => { el.dataset.revealed = "true"; });
          io.disconnect();
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  const style = { "--reveal-i": Math.min(index, 8) } as CSSProperties;
  return createElement(as, { ref, className: cn("reveal", className), style, ...rest }, children);
}

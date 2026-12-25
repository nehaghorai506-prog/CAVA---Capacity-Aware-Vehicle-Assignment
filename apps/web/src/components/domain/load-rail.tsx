import { AlertTriangle, Ban } from "lucide-react";
import { cn } from "@/lib/utils";
import { loadState, percent } from "@/lib/format";

/**
 * Load rail: the signature component (docs/design.md section 6).
 * Track ash, fill white. 85-99%: white with 45 degree black hatch plus "Near limit" text.
 * 100%: solid white with "Full". Above 100% only appears as a refused preview, never as saved state.
 */
export function LoadRail({
  name, load, capacity, size = "md", ticks = true, refusedExcessKg, className,
}: { name: string; load: number; capacity: number; size?: "sm" | "md" | "lg"; ticks?: boolean; refusedExcessKg?: number; className?: string }) {
  const state = loadState(load, capacity);
  const free = Math.max(0, capacity - load);
  const pct = percent(load, capacity);
  const h = size === "sm" ? "h-2.5" : size === "lg" ? "h-6" : "h-4";
  const near = state === "near";
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] font-semibold leading-5">{name}</span>
        <span className="font-mono text-[12px] leading-4 text-fog">
          {load} / {capacity} kg · {free} kg free
        </span>
      </div>
      <div
        role="meter"
        aria-label={`${name} load`}
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={Math.min(load, capacity)}
        aria-valuetext={`${load} of ${capacity} kilograms, ${free} kilograms free`}
        className={cn("relative w-full overflow-hidden rounded-rail bg-ash", h)}
      >
        <div className={cn("absolute inset-y-0 left-0 bg-white", near && "hatch-fill")} style={{ width: `${pct}%` }} />
        {ticks
          ? [25, 50, 75, 85].map((t) => (
              <span key={t} aria-hidden className={cn("absolute inset-y-0 w-px", t === 85 ? (near || state === "full" ? "bg-black" : "bg-smoke/70") : "bg-graphite")} style={{ left: `${t}%` }} />
            ))
          : null}
      </div>
      <div className="flex min-h-4 items-center gap-2 text-[12px] leading-4">
        {near ? (
          <span className="inline-flex items-center gap-1 rounded-sm border border-white px-1.5 font-semibold uppercase"><AlertTriangle className="size-3" aria-hidden />Near limit</span>
        ) : null}
        {state === "full" ? <span className="inline-flex items-center gap-1 rounded-sm bg-white px-1.5 font-semibold uppercase text-black">Full · 0 kg free</span> : null}
        {state === "empty" ? <span className="text-smoke">Empty</span> : null}
      </div>
      {refusedExcessKg ? (
        <div role="alert" className="flex items-center gap-2 rounded-control border-2 border-white bg-black p-2">
          <span aria-hidden className="hazard h-3 w-16 shrink-0" />
          <Ban className="size-4 shrink-0" aria-hidden />
          <span className="text-[12px] leading-4">Refused: over by {refusedExcessKg} kg. Nothing was saved.</span>
        </div>
      ) : null}
    </div>
  );
}

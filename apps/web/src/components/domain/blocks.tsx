"use client";

import { ArrowDown, ArrowUp, GripVertical, MoveRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Comparison, PlanVehicle, Stop } from "@/lib/types";
import { km } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Reveal } from "../motion/reveal";
import { Button } from "../ui/button";
import { LoadRail } from "./load-rail";
import { StatusBadge } from "./status";

export function NextActionBar({ reason, label, onAction, loading, disabled }: { reason: string; label?: string; onAction?: () => void; loading?: boolean; disabled?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-6 gap-y-3 rounded-panel border bg-charcoal px-4 py-3", label ? "border-white" : "border-graphite")}>
      <p className={cn("min-w-0 flex-1 text-[16px] leading-6", !label && "text-smoke")}>{label ? <strong className="mr-2 font-semibold">Next:</strong> : null}{reason}</p>
      {label ? <Button variant="primary" size="lg" onClick={onAction} loading={loading} disabled={disabled}>{label}</Button> : null}
    </div>
  );
}
export function CompareStrip({ comparison, basis, graphVersion, seed, stoppedBy }: { comparison: Comparison | null; basis: string; graphVersion: string | null; seed: number; stoppedBy: string | null }) {
  if (!comparison) return null;
  const { greedy, ga } = comparison;
  const dDist = ga.totalDistanceM - greedy.totalDistanceM;
  return (
    <div className="rounded-panel border border-graphite bg-charcoal p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[16px] leading-6">Plan comparison</h3>
        <span className="font-mono text-[12px] text-smoke">seed {seed}{stoppedBy ? ` · stopped by ${stoppedBy}` : ""}</span>
      </div>
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-left text-[12px] uppercase text-smoke"><th className="py-1 font-semibold">Method</th><th className="py-1 text-right font-semibold">Served</th><th className="py-1 text-right font-semibold">Distance</th><th className="py-1 text-right font-semibold">Vehicles</th></tr>
        </thead>
        <tbody className="font-mono">
          <tr className="border-t border-graphite"><td className="py-1.5 font-sans">Greedy baseline</td><td className="text-right">{greedy.servedCount}</td><td className="text-right">{km(greedy.totalDistanceM)}</td><td className="text-right">{greedy.vehiclesUsed ?? "–"}</td></tr>
          <tr className="border-t border-graphite"><td className="py-1.5 font-sans">GA suggestion</td><td className="text-right">{ga.servedCount}</td><td className="text-right">{km(ga.totalDistanceM)}</td><td className="text-right">{ga.vehiclesUsed ?? "–"}</td></tr>
        </tbody>
      </table>
      <p className="mt-2 text-[12px] leading-4 text-smoke">
        <span className="mr-2 inline-block rounded-sm border border-graphite px-1.5 font-mono">{dDist === 0 ? "same distance" : `${dDist < 0 ? "−" : "+"}${km(Math.abs(dDist))}`}</span>
        {basis === "graph" ? (graphVersion?.startsWith("osm-") ? `Road distances · OpenStreetMap · ${graphVersion}` : `Graph distances · ${graphVersion ?? "simulated grid"}`) : "Haversine estimate × 1.3"}. Estimated, not live traffic.
      </p>
    </div>
  );
}

export function DraftVehicleCard({
  vehicle, readOnly, onMoveRequest, onReorder, onDropOrder, highlightOrderId,
}: {
  vehicle: PlanVehicle; readOnly?: boolean; highlightOrderId?: string;
  onMoveRequest?: (s: Stop, from: PlanVehicle) => void; onReorder?: (s: Stop, dir: -1 | 1, v: PlanVehicle) => void; onDropOrder?: (orderId: string, to: PlanVehicle) => void;
}) {
  const [over, setOver] = useState(false);
  const broken = vehicle.status !== "available";
  return (
    <section
      aria-label={`${vehicle.name} plan`}
      onDragOver={(e) => { if (!readOnly && !broken) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData("text/plain"); if (id && onDropOrder) onDropOrder(id, vehicle); }}
      className={cn("relative overflow-hidden rounded-panel border bg-charcoal p-4", over ? "border-2 border-white" : "border-graphite", broken && "border-2 border-white")}
    >
      {broken ? <div aria-hidden className="hazard absolute inset-x-0 top-0 h-1.5" /> : null}
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-[24px] leading-7">{vehicle.name}</h3>
        <StatusBadge kind={vehicle.status} />
      </div>
      <LoadRail name={`${vehicle.name}`} load={vehicle.loadKg} capacity={vehicle.capacityKg} size="lg" />
      <ol className="mt-3 flex flex-col gap-2" aria-label={`${vehicle.name} stops`}>
        {vehicle.stops.length === 0 ? <li className="text-[14px] text-smoke">No stops. {vehicle.capacityKg} kg free.</li> : null}
        {vehicle.stops.map((s, i) => {
          const delivered = s.status === "delivered";
          return (
            <li
              key={s.orderId}
              draggable={!readOnly && !delivered}
              onDragStart={(e) => e.dataTransfer.setData("text/plain", s.orderId)}
              className={cn("flex items-center gap-2 rounded-control border bg-ink p-2", highlightOrderId === s.orderId ? "border-white" : "border-graphite")}
            >
              {!readOnly && !delivered ? <GripVertical aria-hidden className="size-4 shrink-0 text-smoke" /> : <span className="size-4 shrink-0" />}
              <span className="grid size-7 shrink-0 place-items-center rounded-control border border-white font-display text-[14px]">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 leading-5"><span className="font-mono font-medium">{s.orderCode}</span><span className="truncate text-smoke">{s.customerName}</span></p>
                <p className="font-mono text-[12px] leading-4 text-smoke">
                  {s.weightKg} kg{s.estimatedArrival ? ` · est. ${s.estimatedArrival}` : ""}
                  {s.windowStart ? ` · window ${s.windowStart}–${s.windowEnd}` : ""}
                </p>
                {s.windowWarning ? <p className="dashed-edge mt-1 px-2 py-1 text-[12px] leading-4">{s.windowWarning} Estimated; windows are advisory.</p> : null}
              </div>
              {delivered ? <StatusBadge kind="delivered" /> : null}
              {!readOnly && !delivered ? (
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Move ${s.orderCode} up`} disabled={i === 0 || vehicle.stops[i - 1]?.status === "delivered"} onClick={() => onReorder?.(s, -1, vehicle)}><ArrowUp className="size-4" aria-hidden /></Button>
                  <Button size="sm" variant="ghost" aria-label={`Move ${s.orderCode} down`} disabled={i === vehicle.stops.length - 1} onClick={() => onReorder?.(s, 1, vehicle)}><ArrowDown className="size-4" aria-hidden /></Button>
                  <Button size="sm" variant="secondary" aria-label={`Move order ${s.orderCode}`} onClick={() => onMoveRequest?.(s, vehicle)}><MoveRight className="size-4" aria-hidden />Move order</Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {vehicle.routeDistanceM ? <p className="mt-3 font-mono text-[12px] text-smoke">Route {km(vehicle.routeDistanceM)} · estimated</p> : null}
    </section>
  );
}

export function DriverStopCard({
  stop, next, onDelivered, busy, offline,
}: { stop: { orderCode: string; customerName: string; addressText: string; weightKg: number; status: string; stopSequence: number; deliveredAt: string | null }; next?: boolean; onDelivered?: () => void; busy?: boolean; offline?: boolean }) {
  const delivered = stop.status === "delivered";
  return (
    <article className={cn("relative rounded-panel border border-graphite bg-charcoal p-4", next && "border-2 border-white")}>
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center border border-white bg-charcoal font-display text-[18px]">{stop.stopSequence}</span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[16px] leading-6"><span className="font-mono font-medium">{stop.orderCode}</span><span>{stop.customerName}</span></p>
          <p className="line-clamp-2 text-[14px] leading-5 text-smoke" title={stop.addressText}>{stop.addressText}</p>
          <p className="mt-1 font-mono text-[14px]">{stop.weightKg} kg</p>
        </div>
        <StatusBadge kind={delivered ? "delivered" : next ? "assigned" : "pending"} label={delivered ? "Delivered" : next ? "Next" : "Upcoming"} />
      </div>
      {next && !delivered ? (
        <div className="mt-3">
          <Button variant="primary" size="lg" className="w-full" onClick={onDelivered} loading={busy} disabled={offline}>Mark delivered</Button>
          {offline ? <p className="mt-1 text-[12px] text-smoke">Reconnect to mark delivered.</p> : null}
        </div>
      ) : null}
    </article>
  );
}

export function SectionTitle({ children, index = 0 }: { children: ReactNode; index?: number }) {
  return <Reveal as="h1" index={index} className="text-[36px] leading-10">{children}</Reveal>;
}

"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { AlertBanner, ConnectionBadge, EmptyState, Skeleton } from "@/components/domain/status";
import { DriverStopCard } from "@/components/domain/blocks";
import { RouteView } from "@/components/domain/route-view";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { useAct } from "@/lib/act";
import { get, post } from "@/lib/api";
import { km, todayIST } from "@/lib/format";
import { useLive, useResource } from "@/lib/live";
import { useSession } from "@/lib/session";
import type { DriverView } from "@/lib/types";
import { cn } from "@/lib/utils";

const EVENTS = ["plan.confirmed", "order.delivered", "vehicle.breakdown", "incident.repaired"];

export default function DrivePage() {
  const { me, signOut } = useSession();
  const { state } = useLive();
  const { run, busy } = useAct();
  const date = todayIST();
  const [tab, setTab] = useState<"stops" | "map">("stops");
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const r = useResource(() => get<DriverView>(`/driver/stops?serviceDate=${date}`).then((x) => x.data), [date], EVENTS);
  const d = r.data;
  const next = d?.stops.find((s) => s.status !== "delivered");
  const offline = state !== "live";
  const broken = d?.vehicle?.status === "breakdown";

  return (
    <div className="smoke-field min-h-dvh">
      <header className="sticky top-0 z-20 flex min-h-16 items-center gap-3 border-b border-graphite bg-charcoal px-4">
        <span className="font-display text-[20px] tracking-[0.2em]">CAVA</span>
        <span className="min-w-0 flex-1 truncate text-[14px]">{d ? (d.vehicle?.name ?? "No vehicle") : "Loading…"} · {me?.fullName.split(" ")[0]}</span>
        <ConnectionBadge state={state} />
        <Button variant="ghost" size="sm" onClick={signOut} aria-label="Sign out"><LogOut className="size-4" aria-hidden /></Button>
      </header>
      <main id="main" className="mx-auto flex max-w-[640px] flex-col gap-4 px-4 pb-32 pt-4">
        {offline ? <AlertBanner severity="warning">Connection lost. Reconnecting… Showing the last loaded stops.</AlertBanner> : null}
        {r.error ? <AlertBanner severity="danger" action={<Button onClick={() => void r.reload()}>Reload</Button>}>{r.error.message}</AlertBanner> : null}
        {broken ? <AlertBanner severity="danger">Your vehicle is marked broken down. Wait for the coordinator.</AlertBanner> : null}

        <div role="tablist" aria-label="Driver view" className="grid grid-cols-2 rounded-control border border-graphite bg-ink p-1">
          {(["stops", "map"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("h-12 rounded-control text-[14px] font-semibold capitalize", tab === t ? "bg-white text-black" : "text-smoke")}>{t}</button>
          ))}
        </div>

        {!d ? <Skeleton className="h-40" /> : !d.vehicle ? (
          <EmptyState title="No vehicle linked" body="Ask your admin to link you to a vehicle." />
        ) : tab === "stops" ? (
          <>
            <Reveal as="h1" className="text-[36px] leading-10">{d.stops.length ? "Your stops" : "No confirmed stops yet"}</Reveal>
            {d.routeSummary && d.stops.length ? <p className="font-mono text-[12px] text-smoke">{d.stops.filter((s) => s.status === "delivered").length}/{d.stops.length} delivered · route {km(d.routeSummary.totalDistanceM)} estimated</p> : null}
            {d.stops.length === 0 ? <p className="text-[14px] text-smoke">Your coordinator has not confirmed a plan for today. This page updates by itself.</p> : null}
            {d.stops.map((s) => (
              <DriverStopCard key={s.orderId} stop={s} next={s.orderId === next?.orderId} busy={busy === s.orderId} offline={offline}
                onDelivered={async () => { const ok = await run(s.orderId, () => post(`/orders/${s.orderId}/delivered`, {}), "Order marked delivered"); if (ok) void r.reload(true); }} />
            ))}
          </>
        ) : d.planId && d.vehicle ? (
          <RouteView planId={d.planId} vehicleId={d.vehicle.id} vehicleName={d.vehicle.name} refreshKey={String(d.stops.filter((s) => s.status !== "delivered").length)} />
        ) : <EmptyState title="No route yet" body="A route appears after your coordinator confirms a plan." />}
      </main>

      {d?.vehicle ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-dashed border-graphite bg-charcoal p-4">
          <div className="mx-auto max-w-[640px]">
            <Button variant="secondary" size="lg" className="w-full" disabled={broken} onClick={() => { setReport(true); setNote(""); }}>Report breakdown</Button>
          </div>
        </div>
      ) : null}

      <Dialog open={report} onOpenChange={setReport}>
        <DialogContent title="Report breakdown" description="Your undelivered stops go back to the coordinator. Delivered stops stay delivered.">
          <Field label="Note (optional)">{(id) => <Input id={id} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className="h-12" />}</Field>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" size="lg" onClick={() => setReport(false)}>Cancel</Button>
            <Button variant="danger" size="lg" loading={busy === "bd"} onClick={async () => {
              const ok = await run("bd", () => post(`/vehicles/${d!.vehicle!.id}/breakdown`, note ? { note } : {}), "Breakdown reported");
              if (ok) { setReport(false); void r.reload(true); }
            }}>Report breakdown</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

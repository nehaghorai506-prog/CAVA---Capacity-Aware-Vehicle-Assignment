"use client";

import { Wrench } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AlertBanner, EmptyState, Skeleton, StatusBadge } from "@/components/domain/status";
import { SectionTitle } from "@/components/domain/blocks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { useAct } from "@/lib/act";
import { get, post } from "@/lib/api";
import { useResource } from "@/lib/live";
import { useServiceDate } from "@/lib/service-date";
import type { Dashboard, Vehicle } from "@/lib/types";

const EVENTS = ["vehicle.breakdown", "incident.repaired", "vehicle.updated", "plan.confirmed", "order.updated"];

export default function BreakdownPage() {
  const { date } = useServiceDate();
  const { run, busy } = useAct();
  const dash = useResource(() => get<Dashboard>(`/dashboard?serviceDate=${date}`).then((r) => r.data), [date], EVENTS);
  const veh = useResource(() => get<Vehicle[]>("/vehicles?limit=100").then((r) => r.data), [], EVENTS);
  const [report, setReport] = useState<Vehicle | null>(null);
  const [note, setNote] = useState("");
  const d = dash.data;

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle>Breakdown recovery</SectionTitle>
      {dash.error ? <AlertBanner severity="danger" action={<Button onClick={() => void dash.reload()}>Reload</Button>}>{dash.error.message}</AlertBanner> : null}
      {!d || !veh.data ? <Skeleton className="h-48" /> : (
        <>
          {d.openIncidents.length === 0 ? (
            <EmptyState icon={<Wrench className="size-8" />} title="No open breakdowns." body="If a vehicle breaks down, only its undelivered orders go back to pending. Delivered work stays delivered." />
          ) : (
            <div className="flex flex-col gap-3">
              {d.openIncidents.map((i) => (
                <AlertBanner key={i.id} severity="danger" action={
                  <div className="flex gap-2">
                    {d.cards.pendingOrders > 0 ? <Button variant="primary" asChild><Link href="/allocation">Re-plan</Link></Button> : null}
                    <Button variant={d.cards.pendingOrders > 0 ? "secondary" : "primary"} loading={busy === i.id} onClick={async () => { const ok = await run(i.id, () => post(`/incidents/${i.id}/repaired`, {}), "Vehicle marked repaired"); if (ok) { void dash.reload(true); void veh.reload(true); } }}>Mark repaired</Button>
                  </div>}>
                  <strong>{i.vehicleName}</strong> is broken down. {d.cards.pendingOrders > 0 ? `${d.cards.pendingOrders} pending order${d.cards.pendingOrders === 1 ? "" : "s"} need a vehicle.` : "No orders are waiting."}
                </AlertBanner>
              ))}
              <p className="text-[14px] text-smoke">Re-planning gives you a draft. Orders that fit nowhere are shown as unassigned. You confirm what is feasible.</p>
            </div>
          )}
          <section aria-label="Report a breakdown" className="rounded-panel border border-graphite bg-charcoal p-4">
            <h2 className="mb-3 text-[24px] leading-7">Report a breakdown</h2>
            <ul className="flex flex-col gap-2">
              {veh.data.filter((v) => v.status !== "inactive").map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 rounded-control border border-graphite bg-ink p-3">
                  <span className="flex items-center gap-3"><span className="font-semibold">{v.name}</span><StatusBadge kind={v.status} /></span>
                  <Button variant="danger" disabled={v.status === "breakdown"} onClick={() => { setReport(v); setNote(""); }}>Report breakdown</Button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <Dialog open={!!report} onOpenChange={(o) => !o && setReport(null)}>
        {report ? (
          <DialogContent title={`Report breakdown: ${report.name}`} description="Its undelivered orders return to pending. Delivered orders stay delivered. Other vehicles keep their stops.">
            <Field label="Note (optional)" hint="Up to 300 characters.">{(id) => <Input id={id} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />}</Field>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReport(null)}>Cancel</Button>
              <Button variant="danger" loading={busy === "report"} onClick={async () => {
                const ok = await run("report", () => post(`/vehicles/${report.id}/breakdown`, note ? { note } : {}), "Breakdown reported");
                if (ok) { setReport(null); void dash.reload(true); void veh.reload(true); }
              }}>Report breakdown</Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

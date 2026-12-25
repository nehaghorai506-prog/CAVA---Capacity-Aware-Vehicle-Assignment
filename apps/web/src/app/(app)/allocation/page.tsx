"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { AlertBanner, EmptyState, Skeleton, StatusBadge } from "@/components/domain/status";
import { CompareStrip, DraftVehicleCard, SectionTitle } from "@/components/domain/blocks";
import { LoadRail } from "@/components/domain/load-rail";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/field";
import { useAct } from "@/lib/act";
import { get, patch, post } from "@/lib/api";
import { km } from "@/lib/format";
import { useResource } from "@/lib/live";
import { useServiceDate } from "@/lib/service-date";
import type { CurrentPlans, Plan, PlanVehicle, Stop } from "@/lib/types";

const EVENTS = ["plan.draft.updated", "plan.confirmed", "plan.superseded", "order.created", "order.updated", "order.deleted", "order.delivered", "vehicle.updated", "vehicle.breakdown", "incident.repaired"];

interface Refusal { vehicleName: string; message: string; excessKg: number; capacityKg: number; projectedLoadKg: number }

export default function AllocationPage() {
  const { date } = useServiceDate();
  const { run, busy } = useAct();
  const cur = useResource(() => get<CurrentPlans>(`/plans/current?serviceDate=${date}`).then((r) => r.data), [date], EVENTS);
  const [moving, setMoving] = useState<{ stop: Stop; from: PlanVehicle } | null>(null);
  const [target, setTarget] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [stale, setStale] = useState(false);

  const draft = cur.data?.openDraft ?? null;
  const confirmed = cur.data?.confirmedPlan ?? null;
  const plan: Plan | null = draft ?? confirmed;

  const handleErr = (e: { code: string; message: string; details?: Record<string, unknown> }) => {
    if (e.code === "CAPACITY_EXCEEDED" && e.details) {
      setRefusal({ vehicleName: String(e.details.vehicleName), message: e.message, excessKg: Number(e.details.excessKg), capacityKg: Number(e.details.capacityKg), projectedLoadKg: Number(e.details.projectedLoadKg) });
      return true;
    }
    if (e.code === "PLAN_STALE" || e.code === "VERSION_CONFLICT") { setStale(true); return true; }
  };

  const suggest = async () => {
    setRefusal(null); setStale(false);
    const r = await run("suggest", () => post("/plans/suggest", { serviceDate: date }), "Draft ready for review");
    if (r) void cur.reload(true);
  };
  const move = async (orderId: string, toVehicleId: string | null, toIndex?: number) => {
    if (!draft) return;
    setRefusal(null);
    const r = await run("move", () => patch(`/plans/${draft.planId}/moves`, { orderId, toVehicleId, ...(toIndex !== undefined ? { toIndex } : {}), version: draft.version }), "Order moved", handleErr);
    if (r) { setMoving(null); void cur.reload(true); } else setMoving(null);
  };
  const reorder = (s: Stop, dir: -1 | 1, v: PlanVehicle) => {
    const i = v.stops.findIndex((x) => x.orderId === s.orderId);
    void move(s.orderId, v.vehicleId, i + dir);
  };
  const discard = async () => {
    if (!draft) return;
    const r = await run("discard", () => post(`/plans/${draft.planId}/discard`, { version: draft.version }), "Draft discarded", handleErr);
    if (r) void cur.reload(true);
  };
  const confirm = async () => {
    if (!draft) return;
    const r = await run("confirm", () => post(`/plans/${draft.planId}/confirm`, { version: draft.version }), "Plan confirmed", (e) => { setConfirming(false); return handleErr(e); });
    if (r) { setConfirming(false); void cur.reload(true); }
  };
  const dropOrder = (orderId: string, to: PlanVehicle) => {
    const from = plan?.vehicles.find((v) => v.stops.some((s) => s.orderId === orderId));
    if (from?.vehicleId !== to.vehicleId) void move(orderId, to.vehicleId);
  };

  const preview = (() => {
    if (!moving || !target || !plan) return null;
    const v = plan.vehicles.find((x) => x.vehicleId === target);
    if (!v || v.vehicleId === moving.from.vehicleId) return null;
    const projected = v.loadKg + moving.stop.weightKg;
    return { v, projected, excess: Math.max(0, projected - v.capacityKg) };
  })();

  const readOnly = !draft;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SectionTitle>Vehicle allocation</SectionTitle>
        <Button variant={draft ? "secondary" : "primary"} onClick={suggest} loading={busy === "suggest"}><Sparkles className="size-4" aria-hidden />{confirmed ? "Re-plan" : "Suggest plan"}</Button>
      </div>

      {cur.error ? <AlertBanner severity="danger" action={<Button onClick={() => void cur.reload()}>Reload</Button>}>{cur.error.message}</AlertBanner> : null}
      {stale || draft?.stale ? <AlertBanner severity="stale" action={<Button variant="secondary" onClick={() => { setStale(false); void cur.reload(); }}>Reload</Button>}>This changed on another screen. Reload to see the current version.</AlertBanner> : null}
      {refusal ? (
        <div role="alert" className="rounded-panel border-2 border-white bg-black p-4">
          <p className="font-semibold">{refusal.message}</p>
          <p className="mb-2 text-[12px] text-smoke">The draft was not changed.</p>
          <LoadRail name={`${refusal.vehicleName} (refused preview)`} load={refusal.projectedLoadKg} capacity={refusal.capacityKg} refusedExcessKg={refusal.excessKg} ticks={false} />
        </div>
      ) : null}

      {!cur.data ? <Skeleton className="h-64" /> : !plan ? (
        <EmptyState icon={<Sparkles className="size-8" />} title="No plan for this date." body="Suggest a plan to see capacity-safe loads. You confirm it before drivers see anything." action={<Button variant="primary" onClick={suggest} loading={busy === "suggest"}>Suggest plan</Button>} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className="flex flex-col gap-4 xl:col-span-7">
            <div className="flex items-center gap-3">
              <StatusBadge kind={plan.status} />
              <span className="font-mono text-[12px] text-smoke">plan v{plan.versionNo} · {plan.triggerType === "replan" ? "re-plan" : "initial"}</span>
            </div>
            {plan.vehicles.map((v) => (
              <DraftVehicleCard key={v.vehicleId} vehicle={v} readOnly={readOnly}
                onMoveRequest={(s, from) => { setMoving({ stop: s, from }); setTarget(""); }} onReorder={reorder} onDropOrder={dropOrder} />
            ))}
            <section aria-label="Unassigned orders" className={plan.unassigned.length ? "relative overflow-hidden rounded-panel border-2 border-white bg-black p-4" : "rounded-panel border border-graphite bg-charcoal p-4"}>
              {plan.unassigned.length ? <div aria-hidden className="hazard absolute inset-x-0 top-0 h-1.5" /> : null}
              <h3 className="text-[24px] leading-7">Unassigned</h3>
              {plan.unassigned.length === 0 ? <p className="text-[14px] text-smoke">Every order has a vehicle.</p> : (
                <ul className="mt-2 flex flex-col gap-2">
                  {plan.unassigned.map((u) => (
                    <li key={u.orderId} className="flex flex-wrap items-center gap-2 rounded-control border border-white/60 p-2">
                      <StatusBadge kind="unassigned" />
                      <span className="font-mono font-medium">{u.orderCode}</span>
                      <span className="font-mono text-smoke">{u.weightKg} kg</span>
                      <p className="basis-full text-[14px]">{u.detail}</p>
                      {!readOnly ? <Button size="sm" variant="secondary" onClick={() => { setMoving({ stop: { orderId: u.orderId, orderCode: u.orderCode, weightKg: u.weightKg } as Stop, from: { vehicleId: "" } as PlanVehicle }); setTarget(""); }}>Move order</Button> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="xl:col-span-5"><div className="flex flex-col gap-4 xl:sticky xl:top-24">
            <div className="rounded-panel border border-graphite bg-charcoal p-4">
              <Reveal as="h2" className="text-[24px] leading-7">{draft ? "Draft summary" : "Confirmed plan"}</Reveal>
              <dl className="mt-3 grid grid-cols-3 gap-3 font-mono">
                <div><dt className="font-sans text-[12px] text-smoke">Served</dt><dd className="text-[24px]">{plan.servedCount}</dd></div>
                <div><dt className="font-sans text-[12px] text-smoke">Unassigned</dt><dd className="text-[24px]">{plan.unassignedCount}</dd></div>
                <div><dt className="font-sans text-[12px] text-smoke">Distance</dt><dd className="text-[24px]">{km(plan.totalDistanceM)}</dd></div>
              </dl>
              {draft ? (
                <div className="mt-4 flex flex-col gap-2">
                  {draft.unassignedCount > 0 ? <p className="dashed-edge px-2 py-1 text-[12px]">{draft.unassignedCount} order{draft.unassignedCount === 1 ? "" : "s"} will stay pending. You are confirming only the part that fits.</p> : null}
                  <Button variant="primary" size="lg" onClick={() => setConfirming(true)} disabled={draft.stale}>Confirm plan</Button>
                  <Button variant="secondary" onClick={discard} loading={busy === "discard"}>Discard draft</Button>
                </div>
              ) : <p className="mt-3 text-[14px] text-smoke">This plan is live. Drivers see their own stops.</p>}
            </div>
            <CompareStrip comparison={plan.comparison} basis={plan.distanceBasis} graphVersion={plan.graphVersion} seed={plan.seed} stoppedBy={plan.stoppedBy} />
          </div></aside>
        </div>
      )}

      <Dialog open={!!moving} onOpenChange={(o) => !o && setMoving(null)}>
        {moving ? (
          <DialogContent title="Move order" description={`${moving.stop.orderCode} · ${moving.stop.weightKg} kg`}>
            <Field label="Move to">{(id) => (
              <Select id={id} value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Choose a vehicle</option>
                {plan?.vehicles.filter((v) => v.status === "available" && v.vehicleId !== moving.from.vehicleId).map((v) => <option key={v.vehicleId} value={v.vehicleId}>{v.name} ({v.freeKg} kg free)</option>)}
                {moving.from.vehicleId ? <option value="__none">Unassigned</option> : null}
              </Select>
            )}</Field>
            {preview ? (
              <div className="mt-4"><LoadRail name={`${preview.v.name} after move`} load={Math.min(preview.projected, preview.v.capacityKg)} capacity={preview.v.capacityKg} refusedExcessKg={preview.excess || undefined} ticks={false} />
                {preview.excess ? <p className="mt-2 text-[14px]">{preview.v.name} would carry {preview.projected} kg. Its limit is {preview.v.capacityKg} kg. Remove {preview.excess} kg.</p> : null}</div>
            ) : null}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMoving(null)}>Cancel</Button>
              <Button variant="primary" disabled={!target} loading={busy === "move"} onClick={() => void move(moving.stop.orderId, target === "__none" ? null : target)}>Move order</Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Confirm plan" description={`Confirm the plan for ${date}. Drivers will see this plan immediately.`}>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>Not yet</Button>
            <Button variant="primary" loading={busy === "confirm"} onClick={confirm}>Confirm plan</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

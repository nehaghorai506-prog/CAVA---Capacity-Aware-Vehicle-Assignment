"use client";

import { Activity, CheckCircle2, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertBanner, EmptyState, Skeleton, StatusBadge } from "@/components/domain/status";
import { NextActionBar, SectionTitle } from "@/components/domain/blocks";
import { LoadRail } from "@/components/domain/load-rail";
import { loadGraphFile } from "@/components/domain/route-view";
import { OpsMap, type OpsVehicle } from "@/components/map/maps";
import { Button } from "@/components/ui/button";
import { useAct } from "@/lib/act";
import { get, post } from "@/lib/api";
import { timeHM } from "@/lib/format";
import { useLive, useResource, type LoggedEvent } from "@/lib/live";
import { useServiceDate } from "@/lib/service-date";
import { useShellData } from "@/lib/shell-data";
import type { CurrentPlans, GraphFile, Plan, RouteData } from "@/lib/types";
import { cn } from "@/lib/utils";

const EVENTS = ["order.delivered", "vehicle.breakdown", "incident.repaired", "plan.draft.updated", "plan.confirmed", "plan.superseded", "order.updated"];

function useOpsVehicles(plan: Plan | null): OpsVehicle[] | null {
  const [out, setOut] = useState<OpsVehicle[] | null>(null);
  const key = plan ? `${plan.planId}:${plan.version}:${plan.vehicles.map((v) => v.stops.map((s) => `${s.orderId}${s.status[0]}`).join("")).join("|")}` : "none";
  useEffect(() => {
    let live = true;
    if (!plan) { setOut([]); return; }
    const withStops = plan.vehicles.filter((v) => v.stops.some((s) => s.status !== "delivered"));
    Promise.all(withStops.map((v) => get<RouteData>(`/plans/${plan.planId}/vehicles/${v.vehicleId}/route`).then((r) => ({ v, route: r.data })).catch(() => null)))
      .then((rows) => {
        if (!live) return;
        setOut(rows.filter((r): r is NonNullable<typeof r> => !!r).map(({ v, route }, index) => ({
          id: v.vehicleId, name: v.name, index,
          path: [[route.depot.lng, route.depot.lat], ...route.stops.flatMap((s) => s.path.slice(1)), ...(route.returnLeg?.path.slice(1) ?? [])] as [number, number][],
          stops: v.stops.map((s) => {
            const onRoad = route.stops.find((r) => r.orderId === s.orderId);
            return { orderId: s.orderId, code: s.orderCode, seq: s.stopSequence, lat: onRoad?.lat ?? s.lat, lng: onRoad?.lng ?? s.lng, delivered: s.status === "delivered" };
          }),
        })));
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return out;
}

function describe(e: LoggedEvent, names: Record<string, string>): string | null {
  const p = e.payload ?? {};
  const veh = (id: unknown) => names[String(id)] ?? "A vehicle";
  switch (e.type) {
    case "order.delivered": return `${p.orderCode} delivered by ${veh(p.vehicleId)}`;
    case "vehicle.breakdown": return `${veh(p.vehicleId)} reported a breakdown`;
    case "incident.repaired": return `${veh(p.vehicleId)} is back, marked repaired`;
    case "plan.confirmed": return `Plan v${p.versionNo ?? ""} confirmed`.replace("v ", "");
    case "plan.superseded": return "Previous plan superseded";
    case "order.created": return `Order ${p.orderCode} added`;
    case "order.updated": return `Order ${p.orderCode} edited`;
    case "order.deleted": return `Order ${p.orderCode} deleted`;
    case "vehicle.updated": return `${p.name} ${String(p.change ?? "updated").replace("_", " ")}`;
    default: return null;
  }
}

export default function DashboardPage() {
  const { date } = useServiceDate();
  const router = useRouter();
  const { busy, run } = useAct();
  const { dash: d, error, reload } = useShellData();
  const { log, state } = useLive();
  const cur = useResource(() => get<CurrentPlans>(`/plans/current?serviceDate=${date}`).then((r) => r.data), [date], EVENTS);
  const [graph, setGraph] = useState<GraphFile | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const gi = d?.graph ?? null;
  useEffect(() => { if (gi?.kind === "grid") void loadGraphFile(gi.version).then(setGraph).catch(() => setGraph(null)); else setGraph(null); }, [gi?.kind, gi?.version]);

  const plan: Plan | null = cur.data?.openDraft ?? cur.data?.confirmedPlan ?? null;
  const ops = useOpsVehicles(cur.data ? plan : null);
  const names = useMemo(() => Object.fromEntries((d?.vehicles ?? []).map((v) => [v.id, v.name])), [d]);
  const progress = useMemo(() => Object.fromEntries((plan?.vehicles ?? []).map((v) => {
    const total = v.stops.length, done = v.stops.filter((s) => s.status === "delivered").length;
    return [v.vehicleId, { total, done, next: v.stops.find((s) => s.status !== "delivered")?.orderCode ?? null }];
  })), [plan]);

  const act = async () => {
    if (!d) return;
    const k = d.nextAction.kind;
    if (k === "suggest_plan" || k === "replan") {
      const r = await run("suggest", () => post("/plans/suggest", { serviceDate: date }), "Draft ready for review");
      if (r) router.push("/allocation");
    } else if (k === "review_draft") router.push("/allocation");
    else if (k === "mark_repaired" && d.nextAction.incidentId) {
      await run("repair", () => post(`/incidents/${d.nextAction.incidentId}/repaired`, {}), "Vehicle marked repaired");
      void reload(true);
    } else if (k === "add_vehicle") router.push("/fleet");
    else if (k === "add_orders") router.push("/orders");
  };

  const feed = log.map((e) => ({ e, text: describe(e, names) })).filter((x): x is { e: LoggedEvent; text: string } => !!x.text).slice(0, 8);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <SectionTitle>Dashboard</SectionTitle>
        {d ? (
          <dl aria-label="Day at a glance" className="flex flex-wrap divide-x divide-graphite overflow-hidden rounded-control border border-graphite bg-charcoal">
            {[
              ["Pending", `${d.cards.pendingOrders}`, `${d.cards.pendingWeightKg} kg`],
              ["Assigned", `${d.cards.assignedOrders}`, ""],
              ["Delivered", `${d.cards.deliveredOrders}`, ""],
              ["Vehicles", `${d.cards.availableVehicles}/${d.cards.totalVehicles}`, "available"],
              ["Breakdowns", `${d.cards.openIncidents}`, d.cards.unassignedInDraft ? `${d.cards.unassignedInDraft} unassigned in draft` : ""],
            ].map(([label, value, sub]) => (
              <div key={label} className="flex min-w-[88px] flex-col px-3 py-2">
                <dt className="text-[12px] leading-4 text-smoke">{label}</dt>
                <dd className="flex items-baseline gap-1.5 font-mono"><span className="text-[20px] leading-6">{value}</span><span className="text-[12px] text-smoke">{sub}</span></dd>
              </div>
            ))}
          </dl>
        ) : <Skeleton className="h-14 w-96" />}
      </div>

      {error ? <AlertBanner severity="danger" action={<Button onClick={() => void reload()}>Reload</Button>}>{error.message}</AlertBanner> : null}
      {d?.alerts.map((a) => (
        <AlertBanner key={a.code + a.message} severity={a.severity === "danger" ? "danger" : "warning"} action={<Button variant="secondary" onClick={() => router.push(a.action === "Mark repaired" ? "/breakdown" : "/allocation")}>{a.action}</Button>}>{a.message}</AlertBanner>
      ))}
      {d ? <NextActionBar reason={d.nextAction.reason} label={d.nextAction.kind === "none" ? undefined : d.nextAction.label} onAction={act} loading={busy !== null} /> : <Skeleton className="h-20" />}

      {d && d.vehicles.length === 0 ? (
        <EmptyState icon={<Truck className="size-8" />} title="No vehicles yet." body="Add a vehicle to start planning." action={<Button variant="primary" onClick={() => router.push("/fleet")}>Add vehicle</Button>} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section aria-label="Operations map" className="min-w-0">
            {gi && ops && (gi.kind === "osm" || graph) ? (
              <OpsMap graph={graph} meta={{ kind: gi.kind, label: gi.label, attribution: gi.attribution, version: gi.version, nodeCount: gi.nodeCount, bounds: gi.bounds, depot: gi.depot }} vehicles={ops} selectedId={selected} onSelect={(id) => setSelected((s) => (s === id ? null : id))} className="h-[56dvh] min-h-[380px] xl:h-[calc(100dvh-20rem)] xl:min-h-[460px]" />
            ) : <Skeleton className="h-[56dvh] min-h-[380px]" />}
            {plan ? <p className="mt-2 text-[12px] text-smoke">{plan.status === "draft" ? "Showing the open draft. Nothing is live until you confirm it." : "Showing the confirmed plan. Delivered stops are filled."} Distances and times are estimates, not live traffic.</p> : null}
          </section>

          <div className="flex min-w-0 flex-col gap-5">
            <section aria-label="Fleet" className="rounded-panel border border-graphite bg-charcoal">
              <h2 className="px-4 pt-4 text-[24px] leading-7">Fleet</h2>
              <ul className="divide-y divide-graphite">
                {d?.vehicles.map((v) => {
                  const pr = progress[v.id];
                  const on = selected === v.id;
                  return (
                    <li key={v.id}>
                      <button type="button" onClick={() => setSelected((s) => (s === v.id ? null : v.id))} aria-pressed={on}
                        className={cn("flex w-full flex-col gap-2 px-4 py-3 text-left", on ? "bg-ash" : "hover:bg-ash/60")}>
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{v.name}</span>
                          <StatusBadge kind={v.status} />
                        </span>
                        <LoadRail name="" load={v.loadKg} capacity={v.capacityKg} size="sm" ticks={false} />
                        <span className="flex items-center justify-between font-mono text-[12px] text-smoke">
                          <span>{pr ? `${pr.done}/${pr.total} delivered` : "no stops"}</span>
                          <span>{pr?.next ? `next ${pr.next}` : pr && pr.total > 0 ? "route complete" : ""}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {!d ? <li className="p-4"><Skeleton className="h-24" /></li> : null}
              </ul>
            </section>

            <section aria-label="Live activity" className="rounded-panel border border-graphite bg-charcoal p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[24px] leading-7">Live activity</h2>
                <span className="flex items-center gap-1.5 text-[12px] text-smoke"><Activity className="size-3.5" aria-hidden />{state === "live" ? "Streaming" : "Reconnecting"}</span>
              </div>
              {feed.length === 0 ? (
                <p className="text-[14px] text-smoke">Deliveries, breakdowns and plan changes show up here as they happen.</p>
              ) : (
                <ol className="flex flex-col gap-2">
                  {feed.map(({ e, text }) => (
                    <li key={e.id} className="flex items-start gap-2 text-[14px] leading-5">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-smoke" aria-hidden />
                      <span className="flex-1">{text}</span>
                      <time className="font-mono text-[12px] text-smoke" dateTime={new Date(e.at).toISOString()}>{timeHM(new Date(e.at).toISOString())}</time>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, Skeleton } from "@/components/domain/status";
import { SectionTitle } from "@/components/domain/blocks";
import { RouteView } from "@/components/domain/route-view";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { get } from "@/lib/api";
import { useResource } from "@/lib/live";
import { useServiceDate } from "@/lib/service-date";
import type { CurrentPlans } from "@/lib/types";

export default function RoutesPage() {
  const { date } = useServiceDate();
  const cur = useResource(() => get<CurrentPlans>(`/plans/current?serviceDate=${date}`).then((r) => r.data), [date], ["plan.confirmed", "order.delivered", "vehicle.breakdown"]);
  const plan = cur.data?.confirmedPlan ?? null;
  const candidates = useMemo(() => plan?.vehicles.filter((v) => v.stops.some((s) => s.status !== "delivered")) ?? [], [plan]);
  const [vehicleId, setVehicleId] = useState("");
  useEffect(() => { if (candidates.length && !candidates.some((v) => v.vehicleId === vehicleId)) setVehicleId(candidates[0]!.vehicleId); }, [candidates, vehicleId]);
  const sel = candidates.find((v) => v.vehicleId === vehicleId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionTitle>Routes</SectionTitle>
        {candidates.length ? <Field label="Vehicle">{(id) => <Select id={id} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-48">{candidates.map((v) => <option key={v.vehicleId} value={v.vehicleId}>{v.name}</option>)}</Select>}</Field> : null}
      </div>
      {!cur.data ? <Skeleton className="h-96" /> : !plan ? (
        <EmptyState icon={<MapIcon className="size-8" />} title="No confirmed plan." body="Routes appear once a plan is confirmed." action={<Button asChild variant="primary"><Link href="/allocation">Go to allocation</Link></Button>} />
      ) : !sel ? (
        <EmptyState icon={<MapIcon className="size-8" />} title="Nothing left to route." body="Every stop on the confirmed plan is delivered." />
      ) : (
        <RouteView planId={plan.planId} vehicleId={sel.vehicleId} vehicleName={sel.name} refreshKey={`${plan.planId}:${sel.stops.filter((s) => s.status !== "delivered").length}`} />
      )}
    </div>
  );
}

"use client";

import { Pencil, Plus, Truck } from "lucide-react";
import { useState } from "react";
import { AlertBanner, EmptyState, Skeleton, StatusBadge } from "@/components/domain/status";
import { SectionTitle } from "@/components/domain/blocks";
import { LoadRail } from "@/components/domain/load-rail";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { Table, Td, Th, THead, Tr } from "@/components/ui/table";
import { useAct } from "@/lib/act";
import { ApiError, get, patch, post, put } from "@/lib/api";
import { useResource } from "@/lib/live";
import { useSession } from "@/lib/session";
import type { UserRow, Vehicle } from "@/lib/types";

const EVENTS = ["vehicle.updated", "vehicle.breakdown", "incident.repaired", "plan.confirmed", "order.delivered"];

function fieldErrors(e: unknown): Record<string, string> {
  return e instanceof ApiError ? ((e.details?.fields as Record<string, string> | undefined) ?? {}) : {};
}

function VehicleForm({ vehicle, onDone }: { vehicle: Vehicle | null; onDone: () => void }) {
  const { run, busy } = useAct();
  const [name, setName] = useState(vehicle?.name ?? "");
  const [reg, setReg] = useState(vehicle?.registrationNo ?? "");
  const [cap, setCap] = useState(String(vehicle?.capacityKg ?? ""));
  const [status, setStatus] = useState<string>(vehicle?.status === "inactive" ? "inactive" : "available");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErrs({});
    const capacityKg = Number(cap);
    const ok = await run(
      "save",
      () => vehicle
        ? patch(`/vehicles/${vehicle.id}`, { name, registrationNo: reg || null, capacityKg, ...(vehicle.status !== "breakdown" ? { status } : {}), version: vehicle.version })
        : post("/vehicles", { name, ...(reg ? { registrationNo: reg } : {}), capacityKg }),
      vehicle ? "Vehicle saved" : "Vehicle added",
      (e) => { const f = fieldErrors(e); if (Object.keys(f).length) { setErrs(f); return true; } if (e.code === "VEHICLE_NAME_EXISTS") { setErrs({ name: e.message }); return true; } },
    );
    if (ok) onDone();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Name" error={errs.name}>{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} invalid={!!errs.name} required />}</Field>
      <Field label="Registration (optional)" error={errs.registrationNo}>{(id) => <Input id={id} value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} invalid={!!errs.registrationNo} />}</Field>
      <Field label="Capacity" suffix="kg" error={errs.capacityKg} hint="Whole kilograms. This is the usable limit.">{(id) => <Input id={id} inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))} invalid={!!errs.capacityKg} className="pr-10 font-mono" required />}</Field>
      {vehicle && vehicle.status !== "breakdown" ? (
        <Field label="Status">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)}><option value="available">Available</option><option value="inactive">Inactive</option></Select>}</Field>
      ) : null}
      {vehicle?.status === "breakdown" ? <p className="text-[12px] text-smoke">This vehicle is broken down. Mark it repaired from Breakdown to change its status.</p> : null}
      <div className="flex justify-end gap-2"><Button type="submit" variant="primary" loading={busy === "save"}>{vehicle ? "Save vehicle" : "Add vehicle"}</Button></div>
    </form>
  );
}

function DriverLink({ vehicle, drivers, onDone }: { vehicle: Vehicle; drivers: UserRow[]; onDone: () => void }) {
  const { run, busy } = useAct();
  const change = async (id: string) => {
    const ok = await run("link", () => put(`/vehicles/${vehicle.id}/driver`, { driverUserId: id || null }), "Driver link saved");
    if (ok) onDone();
  };
  return (
    <Select aria-label={`Driver for ${vehicle.name}`} className="h-9 min-w-40" value={vehicle.driver?.id ?? ""} disabled={busy === "link"} onChange={(e) => void change(e.target.value)}>
      <option value="">No driver</option>
      {drivers.filter((d) => d.isActive).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
    </Select>
  );
}

export default function FleetPage() {
  const { me } = useSession();
  const [edit, setEdit] = useState<Vehicle | "new" | null>(null);
  const v = useResource(() => get<Vehicle[]>("/vehicles?limit=100").then((r) => r.data), [], EVENTS);
  const drivers = useResource(() => (me?.role === "admin" ? get<UserRow[]>("/users?role=driver&limit=100").then((r) => r.data) : Promise.resolve([])), [me?.role], ["vehicle.updated"]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <SectionTitle>Fleet</SectionTitle>
        <Button variant="primary" onClick={() => setEdit("new")}><Plus className="size-4" aria-hidden />Add vehicle</Button>
      </div>
      {v.error ? <AlertBanner severity="danger" action={<Button onClick={() => void v.reload()}>Reload</Button>}>{v.error.message}</AlertBanner> : null}
      {!v.data ? <Skeleton className="h-48" /> : v.data.length === 0 ? (
        <EmptyState icon={<Truck className="size-8" />} title="No vehicles yet." body="Add a vehicle to start planning." action={<Button variant="primary" onClick={() => setEdit("new")}>Add vehicle</Button>} />
      ) : (
        <Table caption="Vehicles">
          <THead><Th>Vehicle</Th><Th>Status</Th><Th className="w-[34%]">Confirmed load</Th><Th>Driver</Th><Th className="text-right">Actions</Th></THead>
          <tbody>
            {v.data.map((x) => (
              <Tr key={x.id}>
                <Td><p className="font-semibold">{x.name}</p><p className="font-mono text-[12px] text-smoke">{x.registrationNo ?? "no registration"}</p></Td>
                <Td><StatusBadge kind={x.status} /></Td>
                <Td><LoadRail name="" load={x.activePlanLoadKg} capacity={x.capacityKg} size="sm" ticks={false} /></Td>
                <Td>{me?.role === "admin" ? <DriverLink vehicle={x} drivers={drivers.data ?? []} onDone={() => void v.reload(true)} /> : (x.driver?.fullName ?? <span className="text-smoke">No driver</span>)}</Td>
                <Td className="text-right"><Button size="sm" variant="secondary" onClick={() => setEdit(x)} aria-label={`Edit ${x.name}`}><Pencil className="size-3.5" aria-hidden />Edit</Button></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)}>
        {edit !== null ? (
          <DialogContent title={edit === "new" ? "Add vehicle" : `Edit ${edit.name}`}>
            <VehicleForm vehicle={edit === "new" ? null : edit} onDone={() => { setEdit(null); void v.reload(true); }} />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

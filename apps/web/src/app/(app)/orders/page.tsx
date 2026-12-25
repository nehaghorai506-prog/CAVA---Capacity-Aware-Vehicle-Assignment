"use client";

import { ClipboardList, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { AlertBanner, EmptyState, Skeleton, StatusBadge } from "@/components/domain/status";
import { SectionTitle } from "@/components/domain/blocks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { Table, Td, Th, THead, Tr } from "@/components/ui/table";
import { useAct } from "@/lib/act";
import { ApiError, del, get, patch, post } from "@/lib/api";
import { useResource } from "@/lib/live";
import { useServiceDate } from "@/lib/service-date";
import { useShellData } from "@/lib/shell-data";
import type { Order } from "@/lib/types";

const EVENTS = ["order.created", "order.updated", "order.deleted", "order.delivered", "plan.confirmed", "vehicle.breakdown"];

function OrderForm({ order, date, onDone }: { order: Order | null; date: string; onDone: () => void }) {
  const { run, busy } = useAct();
  const depot = useShellData().dash?.graph?.depot;
  const [f, setF] = useState({
    orderCode: order?.orderCode ?? "", customerName: order?.customerName ?? "", addressText: order?.addressText ?? "",
    lat: String(order?.lat ?? depot?.lat ?? ""), lng: String(order?.lng ?? depot?.lng ?? ""), weightKg: String(order?.weightKg ?? ""),
    windowStart: order?.windowStart ?? "", windowEnd: order?.windowEnd ?? "",
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErrs({});
    const body = {
      orderCode: f.orderCode, serviceDate: order?.serviceDate ?? date, customerName: f.customerName, addressText: f.addressText,
      lat: Number(f.lat), lng: Number(f.lng), weightKg: Number(f.weightKg),
      windowStart: f.windowStart || null, windowEnd: f.windowEnd || null,
    };
    const ok = await run("save", () => (order ? patch(`/orders/${order.id}`, { ...body, version: order.version }) : post("/orders", body)), order ? "Order saved" : "Order added", (e) => {
      const fields = (e.details?.fields as Record<string, string> | undefined) ?? {};
      if (Object.keys(fields).length) { setErrs(fields); return true; }
      if (e.code === "ORDER_CODE_EXISTS") { setErrs({ orderCode: e.message }); return true; }
    });
    if (ok) onDone();
  };
  const err = (k: string) => errs[k];
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
      <Field label="Order code" error={err("orderCode")}>{(id) => <Input id={id} value={f.orderCode} onChange={(e) => setF((s) => ({ ...s, orderCode: e.target.value.toUpperCase() }))} invalid={!!err("orderCode")} className="font-mono" required />}</Field>
      <Field label="Weight" suffix="kg" error={err("weightKg")}>{(id) => <Input id={id} inputMode="numeric" value={f.weightKg} onChange={(e) => setF((s) => ({ ...s, weightKg: e.target.value.replace(/\D/g, "") }))} invalid={!!err("weightKg")} className="pr-10 font-mono" required />}</Field>
      <div className="col-span-2"><Field label="Customer" error={err("customerName")}>{(id) => <Input id={id} value={f.customerName} onChange={set("customerName")} invalid={!!err("customerName")} required />}</Field></div>
      <div className="col-span-2"><Field label="Address" error={err("addressText")}>{(id) => <Input id={id} value={f.addressText} onChange={set("addressText")} invalid={!!err("addressText")} required />}</Field></div>
      <Field label="Latitude" error={err("lat")} hint={depot ? `Must be within 2 km of a road on the ${depot.label.replace(/^Depot \(|\)$/g, "")} network.` : undefined}>{(id) => <Input id={id} inputMode="decimal" value={f.lat} onChange={set("lat")} invalid={!!err("lat")} className="font-mono" />}</Field>
      <Field label="Longitude" error={err("lng")}>{(id) => <Input id={id} inputMode="decimal" value={f.lng} onChange={set("lng")} invalid={!!err("lng")} className="font-mono" />}</Field>
      <Field label="Window start (optional)" error={err("windowStart")}>{(id) => <Input id={id} type="time" value={f.windowStart} onChange={set("windowStart")} className="font-mono [color-scheme:dark]" />}</Field>
      <Field label="Window end (optional)" error={err("windowEnd")} hint="Recorded and warned about, never enforced.">{(id) => <Input id={id} type="time" value={f.windowEnd} onChange={set("windowEnd")} invalid={!!err("windowEnd")} className="font-mono [color-scheme:dark]" />}</Field>
      <div className="col-span-2 flex justify-end"><Button type="submit" variant="primary" loading={busy === "save"}>{order ? "Save order" : "Add order"}</Button></div>
    </form>
  );
}

export default function OrdersPage() {
  const { date } = useServiceDate();
  const { run, busy } = useAct();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Order | "new" | null>(null);
  const [gone, setGone] = useState<Order | null>(null);
  const qs = `serviceDate=${date}&limit=100${status ? `&status=${status}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const r = useResource(() => get<Order[]>(`/orders?${qs}`).then((x) => x.data), [qs], EVENTS);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <SectionTitle>Delivery orders</SectionTitle>
        <Button variant="primary" onClick={() => setEdit("new")}><Plus className="size-4" aria-hidden />Add order</Button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Status">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)} className="w-40"><option value="">All</option><option value="pending">Pending</option><option value="assigned">Assigned</option><option value="delivered">Delivered</option></Select>}</Field>
        <Field label="Search">{(id) => <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, customer or address" className="w-64" />}</Field>
        <p className="pb-2 font-mono text-[12px] text-smoke">{r.data?.length ?? 0} orders · {r.data?.reduce((a, o) => a + o.weightKg, 0) ?? 0} kg · {date}</p>
      </div>
      {r.error ? <AlertBanner severity="danger" action={<Button onClick={() => void r.reload()}>Reload</Button>}>{r.error.message}</AlertBanner> : null}
      {!r.data ? <Skeleton className="h-64" /> : r.data.length === 0 ? (
        <EmptyState icon={<ClipboardList className="size-8" />} title="No orders for this date." body="Add an order, or change the service date." action={<Button variant="primary" onClick={() => setEdit("new")}>Add order</Button>} />
      ) : (
        <Table caption={`Delivery orders for ${date}`}>
          <THead><Th>Order</Th><Th>Customer</Th><Th className="text-right">Weight</Th><Th>Window</Th><Th>Status</Th><Th>Vehicle</Th><Th className="text-right">Actions</Th></THead>
          <tbody>
            {r.data.map((o) => (
              <Tr key={o.id}>
                <Td className="font-mono font-medium">{o.orderCode}</Td>
                <Td><p>{o.customerName}</p><p className="max-w-[28ch] truncate text-[12px] text-smoke" title={o.addressText}>{o.addressText}</p></Td>
                <Td className="text-right font-mono">{o.weightKg} kg</Td>
                <Td className="font-mono text-[12px]">{o.windowStart ? `${o.windowStart}–${o.windowEnd}` : <span className="text-smoke">none</span>}</Td>
                <Td><StatusBadge kind={o.status} /></Td>
                <Td>{o.assignedVehicle?.name ?? <span className="text-smoke">–</span>}</Td>
                <Td className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" disabled={o.status !== "pending"} onClick={() => setEdit(o)} aria-label={`Edit ${o.orderCode}`}><Pencil className="size-3.5" aria-hidden />Edit</Button>
                    <Button size="sm" variant="ghost" disabled={o.status !== "pending"} onClick={() => setGone(o)} aria-label={`Delete ${o.orderCode}`}><Trash2 className="size-3.5" aria-hidden /></Button>
                  </div>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)}>
        {edit !== null ? <DialogContent title={edit === "new" ? "Add order" : `Edit ${edit.orderCode}`} className="w-[min(92vw,640px)]"><OrderForm order={edit === "new" ? null : edit} date={date} onDone={() => { setEdit(null); void r.reload(true); }} /></DialogContent> : null}
      </Dialog>
      <Dialog open={gone !== null} onOpenChange={(o) => !o && setGone(null)}>
        {gone ? (
          <DialogContent title={`Delete ${gone.orderCode}?`} description="Only pending orders can be deleted. This cannot be undone.">
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setGone(null)}>Keep order</Button>
              <Button variant="danger" loading={busy === "del"} onClick={async () => {
                const ok = await run("del", () => del(`/orders/${gone.id}?version=${gone.version}`), "Order deleted", (e: ApiError) => { void e; });
                if (ok) { setGone(null); void r.reload(true); }
              }}>Delete order</Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

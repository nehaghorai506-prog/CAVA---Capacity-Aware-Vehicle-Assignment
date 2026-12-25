"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { AlertBanner, Skeleton, StatusBadge } from "@/components/domain/status";
import { SectionTitle } from "@/components/domain/blocks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { Table, Td, Th, THead, Tr } from "@/components/ui/table";
import { useAct } from "@/lib/act";
import { get, patch, post } from "@/lib/api";
import { useResource } from "@/lib/live";
import { useSession } from "@/lib/session";
import type { UserRow } from "@/lib/types";

export default function UsersPage() {
  const { me } = useSession();
  const { run, busy } = useAct();
  const r = useResource(() => get<UserRow[]>("/users?limit=100").then((x) => x.data), [], ["vehicle.updated"]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ email: "", fullName: "", role: "driver" });
  const [errs, setErrs] = useState<Record<string, string>>({});

  const add = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErrs({});
    const ok = await run("add", () => post("/users", f), "User added", (e) => {
      const fields = (e.details?.fields as Record<string, string> | undefined) ?? {};
      if (Object.keys(fields).length) { setErrs(fields); return true; }
      if (e.code === "EMAIL_EXISTS") { setErrs({ email: e.message }); return true; }
    });
    if (ok) { setOpen(false); setF({ email: "", fullName: "", role: "driver" }); void r.reload(true); }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <SectionTitle>Users</SectionTitle>
        <Button variant="primary" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Add user</Button>
      </div>
      <p className="max-w-prose text-[14px] text-smoke">Add a person's email and role first. They link their sign-in the first time they log in with that email. CAVA never reads the role from Google or Auth0.</p>
      {r.error ? <AlertBanner severity="danger" action={<Button onClick={() => void r.reload()}>Reload</Button>}>{r.error.message}</AlertBanner> : null}
      {!r.data ? <Skeleton className="h-48" /> : (
        <Table caption="CAVA users">
          <THead><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Vehicle</Th><Th>Sign-in</Th><Th>Status</Th><Th className="text-right">Actions</Th></THead>
          <tbody>
            {r.data.map((u) => (
              <Tr key={u.id}>
                <Td className="font-medium">{u.fullName}</Td>
                <Td className="font-mono text-[12px]">{u.email}</Td>
                <Td className="capitalize">{u.role}</Td>
                <Td>{u.vehicle?.name ?? <span className="text-smoke">–</span>}</Td>
                <Td>{u.authLinked ? <StatusBadge kind="confirmed" label="Linked" /> : <StatusBadge kind="pending" label="Not yet" />}</Td>
                <Td>{u.isActive ? <StatusBadge kind="available" label="Active" /> : <StatusBadge kind="inactive" label="Disabled" />}</Td>
                <Td className="text-right">
                  <Button size="sm" variant="secondary" disabled={u.id === me?.id || busy === u.id} loading={busy === u.id}
                    onClick={async () => { const ok = await run(u.id, () => patch(`/users/${u.id}`, { isActive: !u.isActive, version: u.version }), u.isActive ? "User disabled" : "User enabled"); if (ok) void r.reload(true); }}>
                    {u.isActive ? "Disable" : "Enable"}
                  </Button>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Add user" description="This creates a CAVA profile only. It does not create a password.">
          <form onSubmit={add} className="flex flex-col gap-4" noValidate>
            <Field label="Email" error={errs.email}>{(id) => <Input id={id} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} invalid={!!errs.email} required />}</Field>
            <Field label="Full name" error={errs.fullName}>{(id) => <Input id={id} value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} invalid={!!errs.fullName} required />}</Field>
            <Field label="Role">{(id) => <Select id={id} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="driver">Driver</option><option value="coordinator">Coordinator</option><option value="admin">Admin</option></Select>}</Field>
            <div className="flex justify-end"><Button type="submit" variant="primary" loading={busy === "add"}>Add user</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { get } from "./api";
import { useResource } from "./live";
import { useServiceDate } from "./service-date";
import type { Dashboard } from "./types";

interface ShellData { dash: Dashboard | null; error: Error | null; loading: boolean; reload: (quiet?: boolean) => Promise<void> }
const Ctx = createContext<ShellData>({ dash: null, error: null, loading: true, reload: async () => undefined });
export const useShellData = () => useContext(Ctx);

const EVENTS = ["order.created", "order.updated", "order.deleted", "order.delivered", "vehicle.updated", "vehicle.breakdown", "incident.repaired", "plan.draft.updated", "plan.confirmed", "plan.superseded"];

/** One dashboard summary per service date, shared by the nav badges and the dashboard screen. */
export function ShellDataProvider({ children }: { children: ReactNode }) {
  const { date } = useServiceDate();
  const r = useResource(() => get<Dashboard>(`/dashboard?serviceDate=${date}`).then((x) => x.data), [date], EVENTS);
  const value = useMemo(() => ({ dash: r.data, error: r.error, loading: r.loading, reload: r.reload }), [r.data, r.error, r.loading, r.reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

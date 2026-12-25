"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { todayIST } from "./format";

const Ctx = createContext<{ date: string; setDate: (d: string) => void }>({ date: "", setDate: () => undefined });
export const useServiceDate = () => useContext(Ctx);

export function ServiceDateProvider({ children }: { children: ReactNode }) {
  const [date, setDateState] = useState<string>(todayIST());
  useEffect(() => {
    const saved = window.sessionStorage.getItem("cava.date");
    if (saved) setDateState(saved);
  }, []);
  const value = useMemo(() => ({ date, setDate: (d: string) => { window.sessionStorage.setItem("cava.date", d); setDateState(d); } }), [date]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

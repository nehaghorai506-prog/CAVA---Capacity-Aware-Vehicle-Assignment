"use client";

import { AlertTriangle, Check } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface T { id: number; kind: "success" | "failure"; text: string }
const Ctx = createContext<{ push: (kind: T["kind"], text: string) => void }>({ push: () => undefined });
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const push = useCallback((kind: T["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, kind, text }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2 max-md:bottom-auto max-md:top-[72px]" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-start gap-2 rounded-panel border border-white/70 bg-ash p-3 shadow-[0_18px_48px_rgba(0,0,0,.6)]">
            {t.kind === "success" ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
            <p className="text-[14px] leading-5">{t.text}</p>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

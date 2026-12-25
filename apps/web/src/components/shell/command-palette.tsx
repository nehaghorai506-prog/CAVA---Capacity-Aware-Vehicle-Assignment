"use client";

import { CornerDownLeft, LogOut, Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "../ui/dialog";
import { NAV } from "./nav";

interface Cmd { id: string; label: string; hint: string; icon: ReactNode; run: () => void; keywords?: string }

export function CommandPalette({ open, onOpenChange, isAdmin, onSignOut }: { open: boolean; onOpenChange: (o: boolean) => void; isAdmin: boolean; onSignOut: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const cmds = useMemo<Cmd[]>(() => [
    ...NAV.filter((n) => !n.admin || isAdmin).map((n) => ({ id: n.href, label: `Go to ${n.label}`, hint: n.hint, icon: <n.icon className="size-4" aria-hidden />, run: () => router.push(n.href), keywords: n.label })),
    { id: "suggest", label: "Suggest a plan", hint: "Open Allocation and build a draft", icon: <Sparkles className="size-4" aria-hidden />, run: () => router.push("/allocation"), keywords: "plan draft replan" },
    { id: "signout", label: "Sign out", hint: "End this session", icon: <LogOut className="size-4" aria-hidden />, run: onSignOut, keywords: "exit logout" },
  ], [isAdmin, router, onSignOut]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? cmds.filter((c) => `${c.label} ${c.hint} ${c.keywords ?? ""}`.toLowerCase().includes(t)) : cmds;
  }, [q, cmds]);

  useEffect(() => { if (open) { setQ(""); setActive(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  useEffect(() => setActive(0), [q]);

  const go = (c?: Cmd) => { if (!c) return; onOpenChange(false); c.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(shown[active]); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Jump to" description="Type to filter. Arrow keys to move, Enter to go." className="top-[20%] -translate-y-0 p-4">
        <div className="flex items-center gap-2 rounded-control border border-graphite bg-ink px-3">
          <Search className="size-4 text-smoke" aria-hidden />
          <input ref={input} role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={shown[active] ? `cmd-${shown[active]!.id}` : undefined} aria-label="Search pages and actions"
            value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search pages and actions" className="h-11 w-full bg-transparent text-[14px] text-white outline-none placeholder:text-smoke" />
        </div>
        <ul id="cmd-list" role="listbox" className="mt-3 max-h-[50dvh] overflow-y-auto">
          {shown.map((c, i) => (
            <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => go(c)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 py-2", i === active ? "bg-ash text-white" : "text-fog")}>
              <span className="text-smoke">{c.icon}</span>
              <span className="flex-1"><span className="block text-[14px] font-medium leading-5">{c.label}</span><span className="block text-[12px] leading-4 text-smoke">{c.hint}</span></span>
              {i === active ? <CornerDownLeft className="size-4 text-smoke" aria-hidden /> : null}
            </li>
          ))}
          {shown.length === 0 ? <li className="px-3 py-6 text-center text-[14px] text-smoke">Nothing matches “{q}”.</li> : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

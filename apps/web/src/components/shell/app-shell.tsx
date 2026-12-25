"use client";

import { ChevronLeft, ChevronRight, Command, LogOut, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { wakeStore } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useServiceDate } from "@/lib/service-date";
import { useSession } from "@/lib/session";
import { useShellData } from "@/lib/shell-data";
import { todayIST } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SmokeField } from "../motion/smoke-field";
import { Button } from "../ui/button";
import { Dialog, DialogContent } from "../ui/dialog";
import { ConnectionBadge } from "../domain/status";
import { CommandPalette } from "./command-palette";
import { NAV, findNav, type NavItem } from "./nav";

const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function useBadges(): Record<string, { n: number; label: string; urgent?: boolean }> {
  const { dash } = useShellData();
  if (!dash) return {};
  const out: Record<string, { n: number; label: string; urgent?: boolean }> = {};
  if (dash.cards.pendingOrders) out["/orders"] = { n: dash.cards.pendingOrders, label: `${dash.cards.pendingOrders} pending` };
  if (dash.cards.openIncidents) out["/breakdown"] = { n: dash.cards.openIncidents, label: `${dash.cards.openIncidents} open breakdown`, urgent: true };
  if (dash.draft.planId) out["/allocation"] = { n: 1, label: "Draft open" };
  return out;
}

function NavLink({ item, active, badge, compact }: { item: NavItem; active: boolean; badge?: { n: number; label: string; urgent?: boolean }; compact?: boolean }) {
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} title={item.label}
      className={cn("group relative flex min-h-11 items-center gap-3 rounded-control px-3 text-[14px] font-medium", active ? "bg-white text-black" : "text-fog hover:bg-ash hover:text-white", compact && "justify-center px-0")}>
      <item.icon className="size-5 shrink-0" aria-hidden />
      <span className={cn("flex-1", compact && "sr-only")}>{item.label}</span>
      {badge ? (
        <span aria-label={badge.label} className={cn("grid min-w-5 place-items-center rounded-sm border px-1 font-mono text-[11px] leading-4", badge.urgent ? "border-2 border-white bg-black text-white" : active ? "border-black text-black" : "border-graphite text-fog", compact && "absolute right-1 top-1")}>
          {badge.n}
        </span>
      ) : null}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { me, signOut } = useSession();
  const { state } = useLive();
  const { date, setDate } = useServiceDate();
  const badges = useBadges();
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const [waking, setWaking] = useState(false);
  useEffect(() => { setWaking(wakeStore.get()); return wakeStore.subscribe(setWaking); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => setMore(false), [path]);

  const items = NAV.filter((n) => !n.admin || me?.role === "admin");
  const current = findNav(path);
  const doSignOut = useCallback(() => signOut(), [signOut]);
  const isToday = date === todayIST();
  const primary = items.slice(0, 4);

  return (
    <SmokeField>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-control focus:bg-white focus:px-3 focus:py-2 focus:text-black">Skip to content</a>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-graphite bg-charcoal px-3 md:px-5">
        <Link href="/dashboard" className="font-display text-[24px] tracking-[0.2em]" aria-label="CAVA home">CAVA</Link>
        <nav aria-label="Breadcrumb" className="ml-2 hidden min-w-0 items-center gap-2 text-[14px] md:flex">
          <span className="text-smoke">{current?.group ?? "Console"}</span><span aria-hidden className="text-graphite">/</span>
          <span className="truncate font-semibold">{current?.label ?? "Page"}</span>
        </nav>
        <div className="ml-auto flex items-center gap-2 md:gap-3">
          <button type="button" onClick={() => setPalette(true)} className="hidden h-9 items-center gap-2 rounded-control border border-graphite bg-ink px-3 text-[12px] text-smoke hover:border-white hover:text-white lg:flex" aria-label="Search pages and actions (Control K)">
            Jump to… <kbd className="flex items-center gap-0.5 rounded-sm border border-graphite px-1 font-mono text-[11px]"><Command className="size-3" aria-hidden />K</kbd>
          </button>
          <div className="flex items-center rounded-control border border-graphite bg-ink" role="group" aria-label="Service date">
            <Button variant="ghost" size="sm" aria-label="Previous day" onClick={() => setDate(shiftDay(date, -1))} className="h-9 min-h-9 rounded-r-none px-2"><ChevronLeft className="size-4" aria-hidden /></Button>
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Service date" className="h-9 w-[7.2rem] bg-transparent px-1 text-center font-mono text-[13px] text-white [color-scheme:dark]" />
            <Button variant="ghost" size="sm" aria-label="Next day" onClick={() => setDate(shiftDay(date, 1))} className="h-9 min-h-9 rounded-l-none px-2"><ChevronRight className="size-4" aria-hidden /></Button>
          </div>
          {!isToday ? <Button variant="secondary" size="sm" className="hidden sm:inline-flex" onClick={() => setDate(todayIST())}>Today</Button> : null}
          <ConnectionBadge state={state} />
          <span className="hidden text-[14px] xl:inline">{me?.fullName} <span className="text-smoke capitalize">· {me?.role}</span></span>
          <Button variant="ghost" size="sm" onClick={doSignOut} aria-label="Sign out" className="hidden md:inline-flex"><LogOut className="size-4" aria-hidden /></Button>
        </div>
      </header>
      {waking ? <div role="status" className="border-b border-graphite bg-ash px-4 py-2 text-center text-[14px]">Waking the server. This can take about a minute.</div> : null}

      <div className="flex">
        <nav aria-label="Main" className="sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col gap-5 overflow-y-auto border-r border-graphite bg-charcoal p-3 md:flex md:w-[72px] xl:w-[240px]">
          {(["Operate", "Manage"] as const).map((g) => {
            const list = items.filter((n) => n.group === g);
            if (!list.length) return null;
            return (
              <div key={g} className="flex flex-col gap-1">
                <p className="hidden px-3 pb-1 text-[12px] text-smoke xl:block">{g}</p>
                {list.map((n) => (
                  <div key={n.href} className="xl:hidden"><NavLink item={n} active={path === n.href} badge={badges[n.href]} compact /></div>
                ))}
                {list.map((n) => (
                  <div key={`${n.href}-x`} className="hidden xl:block"><NavLink item={n} active={path === n.href} badge={badges[n.href]} /></div>
                ))}
              </div>
            );
          })}
        </nav>
        <main id="main" className="min-w-0 flex-1 px-3 pb-28 pt-5 md:px-6 md:pb-10 lg:px-8">
          <div className="mx-auto max-w-[1680px]">{children}</div>
        </main>
      </div>

      <nav aria-label="Main (compact)" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-graphite bg-charcoal md:hidden">
        {primary.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} className={cn("relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px]", path === n.href ? "text-white" : "text-smoke")}>
            {path === n.href ? <span aria-hidden className="absolute inset-x-4 top-0 h-0.5 bg-white" /> : null}
            <n.icon className="size-5" aria-hidden />{n.label}
            {badges[n.href] ? <span className="absolute right-3 top-1.5 rounded-sm border border-white px-1 font-mono text-[10px] leading-3">{badges[n.href]!.n}</span> : null}
          </Link>
        ))}
        <button type="button" onClick={() => setMore(true)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-smoke"><Menu className="size-5" aria-hidden />More</button>
      </nav>
      <Dialog open={more} onOpenChange={setMore}>
        <DialogContent title="More">
          <ul className="flex flex-col gap-1">
            {items.slice(4).map((n) => <li key={n.href}><NavLink item={n} active={path === n.href} badge={badges[n.href]} /></li>)}
            <li><Button variant="secondary" className="mt-2 w-full" onClick={doSignOut}><LogOut className="size-4" aria-hidden />Sign out</Button></li>
          </ul>
        </DialogContent>
      </Dialog>
      <CommandPalette open={palette} onOpenChange={setPalette} isAdmin={me?.role === "admin"} onSignOut={doSignOut} />
    </SmokeField>
  );
}

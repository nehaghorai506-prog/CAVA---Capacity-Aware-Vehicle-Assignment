"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CapacityDemo } from "@/components/domain/capacity-demo";
import { LoadRail } from "@/components/domain/load-rail";
import { loadGraphFile } from "@/components/domain/route-view";
import { GRID_LABEL, HeroMap } from "@/components/map/maps";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { homeFor, useSession } from "@/lib/session";
import type { GraphFile } from "@/lib/types";

const ROLES = [
  { role: "Coordinator", sees: "Orders, fleet, every plan, live deliveries", does: "Suggests, adjusts and confirms plans. Re-plans after a breakdown." },
  { role: "Driver", sees: "Only their own vehicle and stops", does: "Marks stops delivered and reports a breakdown. Never sees other vehicles." },
  { role: "Admin", sees: "Everything a coordinator sees, plus users and audit", does: "Adds people by email and role. Links drivers to vehicles." },
];

export default function LandingPage() {
  const s = useSession();
  const [graph, setGraph] = useState<GraphFile | null>(null);
  const [p, setP] = useState({ settled: 0, phase: "search" as "search" | "route", km: 0 });
  useEffect(() => { void loadGraphFile().then(setGraph).catch(() => setGraph(null)); }, []);
  const signedIn = s.status === "ready" && s.me;
  // The Auth0 application returns to the origin root. If we arrive with ?code=, route by role once /me resolves.
  const returning = useRef(typeof window !== "undefined" && (/[?&](code|error)=/.test(window.location.search) || window.sessionStorage.getItem("cava.signingIn") === "1"));
  const router = useRouter();
  useEffect(() => {
    if (!returning.current) return;
    if (s.status === "ready" && s.me) { window.sessionStorage.removeItem("cava.signingIn"); router.replace(homeFor(s.me.role)); }
    else if (s.status === "noAccess") { window.sessionStorage.removeItem("cava.signingIn"); router.replace("/no-access"); }
    else if (s.authError) router.replace("/login");
  }, [s.status, s.me, s.authError, router]);

  return (
    <div className="smoke-field">
      <section className="relative isolate flex min-h-dvh flex-col overflow-hidden">
        {graph ? <HeroMap graph={graph} onProgress={setP} className="absolute inset-0 -z-20" /> : <div className="absolute inset-0 -z-20 bg-canvas" />}
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#08090a_0%,#08090aeb_34%,#08090a59_62%,#08090a00_100%)] max-md:bg-[linear-gradient(180deg,#08090af2_0%,#08090abf_55%,#08090a33_100%)]" />

        <header className="flex items-center justify-between px-5 py-5 md:px-12">
          <span className="font-display text-[24px] tracking-[0.2em]">CAVA</span>
          <nav aria-label="Site" className="flex items-center gap-2">
            <Button variant="ghost" asChild className="hidden sm:inline-flex"><a href="#how">How it works</a></Button>
            {signedIn ? (
              <Button variant="primary" asChild><Link href={homeFor(s.me!.role)}>Open console</Link></Button>
            ) : (
              <Button variant="primary" asChild><Link href="/login">Sign in</Link></Button>
            )}
          </nav>
        </header>

        <div className="flex flex-1 flex-col justify-center px-5 pb-60 md:px-12 md:pb-24">
          <Reveal as="h1" className="max-w-[16ch] text-[clamp(3.25rem,9vw,6rem)] leading-[0.92]">Plan the load.</Reveal>
          <Reveal as="h2" index={1} className="max-w-[16ch] text-[clamp(3.25rem,9vw,6rem)] leading-[0.92] text-fog">Keep the day honest.</Reveal>
          <Reveal as="p" index={2} className="mt-6 max-w-[46ch] text-[18px] leading-7 text-fog">
            CAVA assigns delivery orders to vehicles without ever passing a vehicle's limit. A coordinator confirms every plan, drivers see only their own stops, and when a van breaks down the plan says plainly what no longer fits.
          </Reveal>
          <Reveal index={3} className="mt-8 flex flex-wrap gap-3">
            <Button variant="primary" size="lg" asChild><Link href={signedIn ? homeFor(s.me!.role) : "/login"}>{signedIn ? "Open console" : "Sign in to CAVA"}<ArrowRight className="size-4" aria-hidden /></Link></Button>
            <Button variant="secondary" size="lg" asChild><a href="#how">See how a day runs</a></Button>
          </Reveal>
        </div>

        <div className="pointer-events-none absolute bottom-5 left-5 right-5 z-10 flex flex-wrap items-end justify-between gap-3 md:left-12 md:right-12">
          <span className="rounded-control border border-graphite bg-ash px-2 py-1 text-[12px] leading-4">{GRID_LABEL}</span>
          <div className="w-[min(100%,300px)] rounded-panel border border-graphite bg-charcoal p-3" aria-live="off">
            <LoadRail name="Van A · sample route" load={490} capacity={500} size="sm" ticks={false} />
            <p className="mt-2 font-mono text-[12px] text-fog">{p.phase === "search" ? `Dijkstra: ${p.settled} of 81 nodes settled` : `Path: 3 stops · ${p.km.toFixed(1)} km est.`}</p>
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto grid max-w-[1200px] gap-12 px-5 py-24 md:px-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <Reveal as="h2" className="text-[clamp(2rem,4vw,3rem)] leading-[1.02]">Capacity is a hard limit, not a suggestion.</Reveal>
          <p className="mt-4 max-w-[52ch] text-[16px] leading-7 text-fog">
            Weights are whole kilograms. A move that would overload a vehicle is refused with the exact number of kilograms, and the draft stays exactly as it was. The database enforces the same rule, so a bug in the app cannot save an overload.
          </p>
          <ol className="mt-8 flex max-w-[52ch] flex-col gap-4 text-[16px] leading-6">
            <li><strong className="font-semibold">1. Suggest.</strong> A genetic algorithm proposes loads over real shortest paths on the grid, and is never worse than a greedy baseline.</li>
            <li><strong className="font-semibold">2. Confirm.</strong> A person reviews the draft and confirms it in one transaction. Drivers see it at once.</li>
            <li><strong className="font-semibold">3. Re-plan.</strong> After a breakdown, delivered work stays delivered. An order that fits nowhere is shown as unassigned, never forced in.</li>
          </ol>
        </div>
        <CapacityDemo />
      </section>

      <section className="border-y border-graphite bg-charcoal">
        <div className="mx-auto max-w-[1200px] px-5 py-16 md:px-12">
          <h2 className="text-[clamp(1.75rem,3vw,2.25rem)]">Each person sees what their job needs</h2>
          <div className="mt-8 divide-y divide-graphite">
            {ROLES.map((r) => (
              <div key={r.role} className="grid gap-2 py-5 md:grid-cols-[160px_1fr_1.3fr] md:gap-8">
                <h3 className="text-[24px] leading-7">{r.role}</h3>
                <p className="text-[14px] leading-5 text-fog">{r.sees}</p>
                <p className="text-[14px] leading-5 text-smoke">{r.does}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 py-10 text-[14px] text-smoke md:px-12">
        <p>Distances and durations are estimates. They are not live traffic. The animated map above runs on a simulated grid.</p>
        <Button variant="secondary" asChild><Link href={signedIn ? homeFor(s.me!.role) : "/login"}>{signedIn ? "Open console" : "Sign in"}</Link></Button>
      </footer>
    </div>
  );
}

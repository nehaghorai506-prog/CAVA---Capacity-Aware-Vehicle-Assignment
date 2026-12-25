"use client";

import type { ReactNode } from "react";
import { LiveProvider } from "@/lib/live";
import { ServiceDateProvider } from "@/lib/service-date";
import { ShellDataProvider } from "@/lib/shell-data";
import { AppShell } from "@/components/shell/app-shell";
import { Gate } from "@/components/shell/gate";

export default function DispatchLayout({ children }: { children: ReactNode }) {
  return (
    <Gate roles={["admin", "coordinator"]}>
      <ServiceDateProvider>
        <LiveProvider>
          <ShellDataProvider>
            <AppShell>{children}</AppShell>
          </ShellDataProvider>
        </LiveProvider>
      </ServiceDateProvider>
    </Gate>
  );
}

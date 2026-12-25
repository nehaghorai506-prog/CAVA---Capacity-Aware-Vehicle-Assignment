"use client";

import type { ReactNode } from "react";
import { LiveProvider } from "@/lib/live";
import { Gate } from "@/components/shell/gate";

export default function DriverLayout({ children }: { children: ReactNode }) {
  return (
    <Gate roles={["driver"]}>
      <LiveProvider>{children}</LiveProvider>
    </Gate>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Static neutral smoke on the app shell. Never sits behind body copy: panels inside are solid. */
export function SmokeField({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("smoke-field min-h-dvh", className)}>{children}</div>;
}

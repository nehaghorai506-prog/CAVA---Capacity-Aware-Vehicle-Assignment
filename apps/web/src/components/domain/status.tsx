import { AlertTriangle, ArrowRight, Check, Circle, Info, Minus, Pencil, Slash, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ConnState } from "@/lib/live";

type Kind =
  | "pending" | "assigned" | "delivered" | "available" | "breakdown" | "inactive" | "draft" | "confirmed" | "superseded" | "abandoned" | "unassigned" | "open" | "resolved";

const MAP: Record<Kind, { label: string; icon: ReactNode; cls: string }> = {
  pending: { label: "Pending", icon: <Circle className="size-3" />, cls: "border-graphite bg-transparent text-fog" },
  assigned: { label: "Assigned", icon: <ArrowRight className="size-3" />, cls: "border-white bg-ash text-white" },
  delivered: { label: "Delivered", icon: <Check className="size-3" />, cls: "border-white bg-white text-black" },
  available: { label: "Available", icon: <Check className="size-3" />, cls: "border-white bg-white text-black" },
  confirmed: { label: "Confirmed", icon: <Check className="size-3" />, cls: "border-white bg-white text-black" },
  resolved: { label: "Resolved", icon: <Check className="size-3" />, cls: "border-white bg-white text-black" },
  draft: { label: "Draft", icon: <Pencil className="size-3" />, cls: "border-dashed border-white bg-ash text-white" },
  breakdown: { label: "Breakdown", icon: <AlertTriangle className="size-3" />, cls: "border-2 border-white bg-black text-white" },
  open: { label: "Open", icon: <AlertTriangle className="size-3" />, cls: "border-2 border-white bg-black text-white" },
  unassigned: { label: "Unassigned", icon: <AlertTriangle className="size-3" />, cls: "border-2 border-white bg-black text-white" },
  inactive: { label: "Inactive", icon: <Slash className="size-3" />, cls: "border-graphite bg-charcoal text-smoke" },
  superseded: { label: "Superseded", icon: <Minus className="size-3" />, cls: "border-graphite bg-charcoal text-smoke" },
  abandoned: { label: "Discarded", icon: <Minus className="size-3" />, cls: "border-graphite bg-charcoal text-smoke" },
};

export function StatusBadge({ kind, label }: { kind: string; label?: string }) {
  const m = MAP[kind as Kind] ?? MAP.pending;
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 text-[12px] font-semibold uppercase leading-4", m.cls)}>
      <span aria-hidden>{m.icon}</span>
      {label ?? m.label}
    </span>
  );
}

export function ConnectionBadge({ state }: { state: ConnState }) {
  const live = state === "live";
  const reconnecting = state === "reconnecting" || state === "connecting";
  return (
    <span className="inline-flex items-center gap-2 text-[12px] font-medium leading-4" role="status" aria-label={`Connection: ${live ? "Live" : reconnecting ? "Reconnecting" : "Offline"}`}>
      {live ? (
        <span aria-hidden className="size-2 rounded-full bg-white" />
      ) : reconnecting ? (
        <span aria-hidden className="pulse-ring size-2 rounded-full border border-white" />
      ) : (
        <WifiOff aria-hidden className="size-3 text-smoke" />
      )}
      <span className={cn(!live && !reconnecting && "text-smoke")}>{live ? "Live" : reconnecting ? "Reconnecting" : "Offline"}</span>
    </span>
  );
}

export function AlertBanner({
  severity = "info", children, action, className,
}: { severity?: "danger" | "warning" | "info" | "stale"; children: ReactNode; action?: ReactNode; className?: string }) {
  const style =
    severity === "danger"
      ? "border-2 border-white bg-black"
      : severity === "warning" || severity === "stale"
        ? "dashed-edge border border-graphite bg-charcoal"
        : "border border-graphite bg-charcoal";
  return (
    <div role={severity === "danger" ? "alert" : "status"} className={cn("relative flex items-center gap-3 overflow-hidden rounded-panel p-3", style, className)}>
      {severity === "danger" ? <span aria-hidden className="hazard absolute inset-x-0 top-0 h-1.5" /> : null}
      <span aria-hidden className={cn(severity === "danger" && "mt-1")}>{severity === "info" ? <Info className="size-5" /> : <AlertTriangle className="size-5" />}</span>
      <div className="min-w-0 flex-1 text-[14px] leading-5">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-panel border border-dashed border-graphite bg-charcoal px-6 py-10 text-center">
      <span aria-hidden className="text-smoke">{icon}</span>
      <h3 className="text-[24px] leading-7">{title}</h3>
      {body ? <p className="max-w-md text-[14px] text-smoke">{body}</p> : null}
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-control bg-ash", className)} />;
}

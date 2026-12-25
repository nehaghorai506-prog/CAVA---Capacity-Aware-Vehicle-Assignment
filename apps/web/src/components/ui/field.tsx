"use client";

import { AlertTriangle } from "lucide-react";
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface FieldProps { label: string; error?: string; hint?: string; suffix?: string; children: (id: string, describedBy: string | undefined) => ReactNode }

export function Field({ label, error, hint, suffix, children }: FieldProps) {
  const id = useId();
  const msgId = error || hint ? `${id}-msg` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[14px] font-medium text-white">{label}</label>
      <div className="relative">
        {children(id, msgId)}
        {suffix ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[12px] text-smoke">{suffix}</span> : null}
      </div>
      {error ? (
        <p id={msgId} className="flex items-center gap-1 text-[12px] leading-4 text-white"><AlertTriangle className="size-3.5" aria-hidden /> {error}</p>
      ) : hint ? (
        <p id={msgId} className="text-[12px] leading-4 text-smoke">{hint}</p>
      ) : null}
    </div>
  );
}

const control = "h-10 w-full rounded-control border border-graphite bg-ink px-3 text-[14px] text-white placeholder:text-smoke focus:border-white disabled:opacity-40";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input({ className, invalid, ...p }, ref) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={cn(control, invalid && "border-white", className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select({ className, invalid, children, ...p }, ref) {
  return <select ref={ref} aria-invalid={invalid || undefined} className={cn(control, "appearance-none pr-8", invalid && "border-white", className)} {...p}>{children}</select>;
});

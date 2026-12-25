"use client";

import { useCallback, useState } from "react";
import { ApiError } from "./api";
import { useToast } from "@/components/ui/toast";

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "PLAN_STALE" || e.code === "VERSION_CONFLICT") return "This changed on another screen. Reload to see the current version.";
    return e.message;
  }
  return "Something did not go through. Try again.";
}

/** Run one mutation with busy state, success/failure toast and a typed error callback. */
export function useAct() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, success?: string, onError?: (e: ApiError) => boolean | void): Promise<T | undefined> => {
      setBusy(key);
      try {
        const v = await fn();
        if (success) toast.push("success", success);
        return v;
      } catch (e) {
        const handled = e instanceof ApiError ? onError?.(e) : false;
        if (!handled) toast.push("failure", errorText(e));
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );
  return { busy, run };
}

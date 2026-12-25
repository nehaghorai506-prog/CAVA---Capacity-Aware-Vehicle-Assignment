"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { UserRole } from "@cava/shared";
import { homeFor, useSession } from "@/lib/session";
import { Button } from "../ui/button";
import { AlertBanner, Skeleton } from "../domain/status";

/** Role gate shared by the dispatch shell and the driver view. */
export function Gate({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const s = useSession();
  const router = useRouter();
  useEffect(() => {
    if (s.status === "signedOut") router.replace("/login");
    else if (s.status === "noAccess") router.replace("/no-access");
    else if (s.status === "ready" && s.me && !roles.includes(s.me.role)) router.replace(homeFor(s.me.role));
  }, [s.status, s.me, roles, router]);

  if (s.status === "unconfigured")
    return <Centered><AlertBanner severity="warning">Sign-in is not configured for this build. Set the NEXT_PUBLIC_AUTH0_* values and rebuild.</AlertBanner></Centered>;
  if (s.status === "error")
    return (
      <Centered>
        <AlertBanner severity="danger" action={<Button onClick={s.reload}>Reload</Button>}>{s.error?.message ?? "CAVA could not load your account."}</AlertBanner>
      </Centered>
    );
  if (s.status !== "ready" || !s.me || !roles.includes(s.me.role))
    return <Centered><div className="w-72 space-y-3" aria-busy="true" aria-label="Loading"><Skeleton className="h-6" /><Skeleton className="h-6 w-2/3" /></div></Centered>;
  return <>{children}</>;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="grid min-h-dvh place-items-center p-6"><div className="w-full max-w-md">{children}</div></div>;
}

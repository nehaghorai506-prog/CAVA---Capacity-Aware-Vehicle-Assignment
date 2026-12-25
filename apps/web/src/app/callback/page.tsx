"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useSession } from "@/lib/session";

/** Static callback. The Auth0 SDK finishes the redirect; this page only routes by /me. */
export default function CallbackPage() {
  const s = useSession();
  const router = useRouter();
  useEffect(() => {
    if (s.status === "ready" && s.me) router.replace(homeFor(s.me.role));
    else if (s.status === "noAccess") router.replace("/no-access");
    else if (s.status === "signedOut") router.replace("/login");
  }, [s.status, s.me, router]);
  return (
    <main id="main" className="grid min-h-dvh place-items-center p-6">
      <p role="status" className="sr-only">Signing you in</p>
      {s.status === "error" ? <p className="text-[14px]">{s.error?.message} <button className="underline" onClick={s.reload}>Reload</button></p> : null}
    </main>
  );
}

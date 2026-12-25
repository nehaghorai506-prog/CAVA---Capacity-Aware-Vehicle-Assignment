"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandStage } from "@/components/brand/stage";
import { Button } from "@/components/ui/button";
import { AlertBanner } from "@/components/domain/status";
import { Reveal } from "@/components/motion/reveal";
import { env } from "@/lib/env";
import { homeFor, useSession } from "@/lib/session";

export default function LoginPage() {
  const s = useSession();
  const router = useRouter();
  const [email, setEmail] = useState(false);
  useEffect(() => {
    if (s.status === "ready" && s.me) router.replace(homeFor(s.me.role));
    if (s.status === "noAccess") router.replace("/no-access");
  }, [s.status, s.me, router]);

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <div className="flex lg:w-[58%]"><BrandStage /></div>
      <main id="main" className="flex flex-1 items-center justify-center bg-charcoal p-8">
        <div className="w-full max-w-[440px]">
          <Reveal as="h2" className="text-[36px] leading-10">Sign in</Reveal>
          <p className="mt-2 text-[14px] text-smoke">CAVA roles come from CAVA, not from your Google account.</p>
          <div className="mt-6 flex flex-col gap-3">
            {s.status === "unconfigured" ? (
              <AlertBanner severity="warning">Sign-in is not configured for this build. An administrator must set the Auth0 values and rebuild.</AlertBanner>
            ) : null}
            <Button variant="primary" size="lg" className="w-full" onClick={() => s.signIn({ connection: "google-oauth2" })} disabled={s.status === "unconfigured" || s.status === "loading"}>
              Continue with Google
            </Button>
            {env.dbFallback ? (
              <div>
                <button type="button" className="text-[14px] text-smoke underline underline-offset-4 hover:text-white" aria-expanded={email} onClick={() => setEmail((v) => !v)}>or use email</button>
                {email ? <Button variant="secondary" size="lg" className="mt-3 w-full" onClick={() => s.signIn({ connection: "Username-Password-Authentication" })}>Sign in with email</Button> : null}
              </div>
            ) : null}
            {s.authError ? (
              <AlertBanner severity="danger">
                <strong className="font-semibold">Auth0 could not finish sign-in.</strong> {s.authError}
              </AlertBanner>
            ) : null}
            {s.status === "error" ? <AlertBanner severity="danger" action={<Button onClick={s.reload}>Reload</Button>}>{s.error?.message}</AlertBanner> : null}
          </div>
          <p className="mt-8 text-[12px] leading-4 text-smoke">There is no public sign-up. Your admin adds your email first. Distances and times shown in CAVA are estimates, not live traffic.</p>
        </div>
      </main>
    </div>
  );
}

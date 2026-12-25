"use client";

import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/motion/reveal";
import { useSession } from "@/lib/session";

const COPY: Record<string, { title: string; body: string }> = {
  USER_DISABLED: { title: "Account disabled", body: "This account has been disabled. Ask your admin." },
  ACCOUNT_LINK_CONFLICT: { title: "Sign-in already linked", body: "This email is already linked to a different sign-in account. Ask your admin." },
  EMAIL_NOT_VERIFIED: { title: "Verify your email", body: "Auth0 says this email is not verified yet. Open the verification message in your inbox, then sign in again." },
  EMAIL_CLAIM_MISSING: { title: "Email not shared", body: "Sign-in worked, but Auth0 did not pass your email to CAVA. An administrator needs to add the CAVA Post-Login Action to the Login flow." },
};

export default function NoAccessPage() {
  const { error, signOut, signedInEmail } = useSession();
  const c = COPY[error?.code ?? ""] ?? { title: "Access not set up", body: "Your sign-in worked, but CAVA access is not set up yet. Ask your admin to add your email." };
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-ink p-6">
      <div className="w-full max-w-md rounded-panel border border-graphite bg-charcoal p-8">
        <Reveal as="h1" className="text-[36px] leading-10">{c.title}</Reveal>
        <p className="mt-3 text-[16px] leading-6 text-fog">{c.body}</p>
        {signedInEmail ? <p className="mt-3 font-mono text-[12px] text-smoke">Signed in as {signedInEmail}</p> : null}
        {error ? <p className="mt-1 font-mono text-[12px] text-smoke">Code: {error.code}</p> : null}
        <Button className="mt-6" variant="secondary" onClick={signOut}>Sign out</Button>
      </div>
    </main>
  );
}
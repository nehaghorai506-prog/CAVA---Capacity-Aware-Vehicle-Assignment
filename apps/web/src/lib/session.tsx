"use client";

import { Auth0Provider, useAuth0 } from "@auth0/auth0-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, get, setTokenGetter } from "./api";
import { env } from "./env";
import type { Me } from "./types";

export type SessionStatus = "loading" | "signedOut" | "ready" | "noAccess" | "error" | "unconfigured";
export interface Session {
  status: SessionStatus;
  me: Me | null;
  error: ApiError | null;
  /** Error reported by Auth0 on the redirect back (for example the application is not authorized for the API). */
  authError: string | null;
  /** Email Auth0 reports for the signed-in identity, for support messages only. */
  signedInEmail: string | null;
  signIn: (opts?: { connection?: string }) => void;
  signOut: () => void;
  reload: () => void;
}

const Ctx = createContext<Session | null>(null);
export const useSession = (): Session => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside provider");
  return v;
};

const NO_ACCESS = new Set(["USER_NOT_PROVISIONED", "USER_DISABLED", "ACCOUNT_LINK_CONFLICT", "EMAIL_NOT_VERIFIED", "EMAIL_CLAIM_MISSING"]);

/** Loads /me once a token source exists. Tokens never touch CAVA-owned storage. */
function useMe(authed: boolean, loading: boolean, tokenReady: boolean) {
  const [state, setState] = useState<{ me: Me | null; error: ApiError | null; status: SessionStatus }>({ me: null, error: null, status: "loading" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (loading) return;
    if (!authed || !tokenReady) { setState({ me: null, error: null, status: "signedOut" }); return; }
    let live = true;
    get<Me>("/me")
      .then((r) => live && setState({ me: r.data, error: null, status: "ready" }))
      .catch((e: ApiError) => {
        if (!live) return;
        if (e instanceof ApiError && NO_ACCESS.has(e.code)) setState({ me: null, error: e, status: "noAccess" });
        else if (e instanceof ApiError && (e.code === "UNAUTHENTICATED" || e.code === "TOKEN_INVALID" || e.code === "TOKEN_EXPIRED")) setState({ me: null, error: e, status: "signedOut" });
        else setState({ me: null, error: e, status: "error" });
      });
    return () => { live = false; };
  }, [authed, loading, tokenReady, nonce]);
  return { ...state, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

function Auth0Session({ children }: { children: ReactNode }) {
  const a = useAuth0();
  const [tokenReady, setTokenReady] = useState(false);
  useEffect(() => {
    if (!a.isAuthenticated) { setTokenGetter(null); setTokenReady(false); return; }
    setTokenGetter(async () => {
      const t = await a.getAccessTokenSilently({ authorizationParams: { audience: env.auth0Audience } });
      if (!t) throw new Error("No access token");
      return t;
    });
    setTokenReady(true);
  }, [a.isAuthenticated, a.getAccessTokenSilently]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useMe(a.isAuthenticated, a.isLoading, tokenReady);
  const value = useMemo<Session>(() => ({
    status: m.status, me: m.me, error: m.error, reload: m.reload, authError: a.error?.message ?? null, signedInEmail: a.user?.email ?? null,
    signIn: (opts) => { window.sessionStorage.setItem("cava.signingIn", "1"); void a.loginWithRedirect(opts?.connection ? { authorizationParams: { connection: opts.connection } } : undefined); },
    signOut: () => void a.logout({ logoutParams: { returnTo: window.location.origin } }),
  }), [m.status, m.me, m.error, m.reload, a]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Local end-to-end checks only: compiled in when NEXT_PUBLIC_TEST_AUTH=1, absent from production builds. */
const TEST_AUTH = process.env.NEXT_PUBLIC_TEST_AUTH === "1";
function TestSession({ children }: { children: ReactNode }) {
  const [tok, setTok] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.localStorage.getItem("cava.test.token");
    setTok(t);
    setTokenGetter(t ? async () => t : null);
    setReady(true);
  }, []);
  const m = useMe(!!tok, !ready, !!tok);
  const value = useMemo<Session>(() => ({
    status: m.status, me: m.me, error: m.error, reload: m.reload, authError: null, signedInEmail: null,
    signIn: () => undefined,
    signOut: () => { window.localStorage.removeItem("cava.test.token"); window.location.href = "/"; },
  }), [m.status, m.me, m.error, m.reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function Unconfigured({ children }: { children: ReactNode }) {
  const value = useMemo<Session>(() => ({ status: "unconfigured", me: null, error: null, authError: null, signedInEmail: null, signIn: () => undefined, signOut: () => undefined, reload: () => undefined }), []);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  if (TEST_AUTH) return <TestSession>{children}</TestSession>;
  if (!env.auth0Configured) return <Unconfigured>{children}</Unconfigured>;
  return (
    <Auth0Provider
      domain={env.auth0Domain}
      clientId={env.auth0ClientId}
      authorizationParams={{ redirect_uri: typeof window === "undefined" ? undefined : window.location.origin, audience: env.auth0Audience, scope: "openid profile email offline_access" }}
      useRefreshTokens
      cacheLocation="localstorage"
    >
      <Auth0Session>{children}</Auth0Session>
    </Auth0Provider>
  );
}

export const homeFor = (role: Me["role"]) => (role === "driver" ? "/drive" : "/dashboard");

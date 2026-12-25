# 17 — Authentication and RBAC

## Purpose

Define how Auth0 signs users in, how Supabase trusts Auth0, how the Node API checks identity and role, and how to set it up end to end.

## Depends on

[03-users-and-roles.md](03-users-and-roles.md), [08-business-rules.md](08-business-rules.md), [14-data-model.md](14-data-model.md), [15-api-contract.md](15-api-contract.md), [16-real-time-events.md](16-real-time-events.md).

## Main content

### 1. What is already set up

The screenshot from the team shows the Supabase project's **Authentication → Third-Party Auth** page:

| Item | Current value |
| --- | --- |
| Provider | Auth0 |
| Status | **ENABLED** |
| Auth0 Domain Name | `dev-c2ahg5e8qz7sbd55.jp` |
| Billing scope | Auth0 third-party MAUs; small pilot use is expected to stay inside the project's free allowance |

**Do not click "Delete integration".** The Supabase side of the link exists. The remaining work is on the Auth0 tenant and in the two apps (Next.js and Node API).

If the integration ever has to be recreated, use Supabase Dashboard → Authentication → Third-Party Auth → **Add provider → Auth0** with the tenant ID/region, or the equivalent `supabase/config.toml` entry from the Supabase Auth0 guide (R8). For this project, record the values above and check the dashboard instead of recreating it.

### 2. The three jobs, kept separate

| Job | Owner | Proof used by CAVA |
| --- | --- | --- |
| "Who is this person?" | **Auth0** (Google or optional email/password) | Signed Auth0 token: `sub`, `iss`, `aud`, `exp` |
| "What may this person do in CAVA?" | **CAVA Node API** | Active row in `profiles` looked up by `auth0_sub`; `role` column |
| "May a direct Supabase Data API call run?" | **Supabase + RLS** | Auth0 ID token with literal `role: "authenticated"`; then table privileges/RLS. In this pilot direct access is denied anyway. |

CAVA roles are **not** stored in Auth0 app metadata for authorization. Auth0 may show a login, but if the CAVA profile is missing, disabled or coordinator-only, the API refuses the action.

### 3. Tokens: which one goes where

| Token | Issued for | Sent to | Must contain | Never sent to |
| --- | --- | --- | --- | --- |
| **API access token** | Auth0 API with identifier `AUTH0_AUDIENCE` (for example `https://cava-api.onrender.com/api/v1`) | Node API (`Authorization: Bearer`) and WebSocket `auth` frame | `iss`, `sub`, `aud` including API identifier, `exp`, optional namespaced email claims | Supabase Data API, URLs, logs |
| **ID token** | Auth0 SPA application | Only a Supabase client if direct Data API use is ever enabled; not used by the Node API | `iss`, `aud` = client ID, `sub`, **literal** `role: "authenticated"` | Node API as its bearer token |
| **Refresh token** | Auth0 SPA application | Only Auth0 token endpoint through the Auth0 SDK | Rotation counter, bound audience/scopes | Node API, Supabase, logs |

Why the split matters:
- Supabase requires the literal claim `role` in the **ID token**. Auth0 strips non-namespaced custom claims such as `role` from access tokens with an API audience, so `api.accessToken.setCustomClaim('role', ...)` does not work (R8).
- The Node API needs an access token whose audience is the CAVA API, not the SPA client ID. An ID token should not be accepted as an API bearer token.
- For a first-sign-in link, the API needs the user's verified email. Auth0 does not put `email` in an access token by default; the Post-Login Action adds a namespaced `email` and `email_verified` claim.

### 4. End-to-end setup in Auth0

The steps below assume the Supabase side stays as shown in the screenshot. Perform them in the Auth0 tenant that corresponds to `dev-c2ahg5e8qz7sbd55.jp`. Keep every value in a password manager or shared secret store; never commit it.

#### Step 4.1 — Verify the tenant domain and signing key

1. Open the Auth0 Dashboard for this tenant. Confirm the domain exactly matches `dev-c2ahg5e8qz7sbd55.jp` (no `https://`, no trailing slash, unless the dashboard shows a different canonical domain).
2. Check that OIDC discovery is reachable: `https://dev-c2ahg5e8qz7sbd55.jp/.well-known/openid-configuration` should return JSON with `issuer` and `jwks_uri`. If the domain does not resolve, use the tenant's actual OIDC issuer URL from Auth0 and update Supabase, not the other way around.
3. In Auth0, go to **Tenant Settings → Advanced** (or the current Signing Keys location) and confirm the tenant signs with **RS256**. Supabase does not accept HS256 or PS256 from Auth0 tenants (R8). Do not rotate keys during the demo.

**Why:** Supabase reads the tenant's public keys from OIDC discovery; the Node API will read JWKS from the same issuer. Both must agree on issuer and key material. Auth0 key rotation can take up to 30 minutes to appear in Supabase (R13).

#### Step 4.2 — Create the Auth0 API (the Node API audience)

1. Auth0 Dashboard → **Applications → APIs → Create API**.
2. Name: `CAVA API`.
3. Identifier (audience): the deployed API base URL, for example `https://cava-api.onrender.com/api/v1`. Use the real Render hostname. The SPA and API must use the **same exact string**, including no accidental trailing slash.
4. Signing Algorithm: **RS256**.
5. In the API's settings, set **Token Expiration (Seconds)** to `900` (15 minutes).
6. Enable **Allow Offline Access** so the SPA can request `offline_access` and use rotating refresh tokens.
7. Enable **Allow Skipping User Consent for First-Party Applications** if Auth0 requires it for silent token retrieval in your tenant (R14). This is a first-party SPA, not a third-party app store client.
8. Leave RBAC/permissions in Auth0 disabled; CAVA roles are not Auth0 permissions.

Record:
- Auth0 API audience → `AUTH0_AUDIENCE` (API) and `NEXT_PUBLIC_AUTH0_AUDIENCE` (web).

#### Step 4.3 — Create the Auth0 SPA application

1. Auth0 Dashboard → **Applications → Applications → Create Application**.
2. Name: `CAVA Web`. Type: **Single Page Application**.
3. In **Settings → Application URIs**, set:
   - Allowed Callback URLs: `http://localhost:3000/callback`, `https://<cava-web-host>/callback` (use the actual Vercel production hostname, for example `https://cava-web.vercel.app/callback`).
   - Allowed Logout URLs: `http://localhost:3000/`, `https://<cava-web-host>/`.
   - Allowed Web Origins: `http://localhost:3000`, `https://<cava-web-host>`.
   - Do not use wildcards. Do not add the backend host to these URL fields.
   - Vercel Preview deployments get their own `*-<team>.vercel.app` URLs. The production URL above is the demo target. Add an exact preview URL to these fields only if sign-in on that preview is needed; do not assume wildcard support.
4. In **Settings → Refresh Token Rotation**, enable rotation with a reuse interval of `0` seconds for the pilot (the default is also acceptable; do not lengthen it). Set refresh-token expiration to a short window appropriate for a demo, for example an absolute lifetime of 7 days and inactivity expiration of 1 day, if the fields are available on the plan. Record the chosen values.
5. In **Settings → Advanced → Grant Types**, keep Authorization Code, Refresh Token and Implicit? No: disable Implicit and Password. The SPA uses Authorization Code with PKCE only.
6. Do not put a client secret into the web app. The client ID is public.
7. In **Connections**, enable the Google connection for this application. If you want the email/password fallback, also enable the database connection. Do not enable other social connections.

Record:
- Auth0 SPA client ID → `NEXT_PUBLIC_AUTH0_CLIENT_ID`.

#### Step 4.4 — Add the Post-Login Action

Create an Auth0 Action in the **Login** flow:

1. Auth0 Dashboard → **Actions → Library → Build Custom**; name it `CAVA claims`.
2. Trigger: **Login / Post Login**.
3. Use this code, replacing the namespace with a URL you control (it does not need to resolve, but it must be a valid HTTPS URL-like namespace; keep it stable):

```javascript
exports.onExecutePostLogin = async (event, api) => {
  // 1) Supabase Third-Party Auth requires this literal claim in the ID token.
  //    Do NOT put this on the API access token; Auth0 strips non-namespaced
  //    claims from access tokens that have an API audience.
  api.idToken.setCustomClaim('role', 'authenticated');

  // 2) The CAVA API needs the email to match a pre-provisioned profile
  //    on first sign-in. Keep custom claims namespaced in access tokens.
  const ns = 'https://cava.innoventix.app/claims';
  api.accessToken.setCustomClaim(`${ns}/email`, event.user.email || '');
  api.accessToken.setCustomClaim(
    `${ns}/email_verified`,
    Boolean(event.user.email_verified)
  );
};
```

4. **Deploy** the Action, then drag it into the Login flow so it runs for every login, and click **Apply**.
5. Test in the Action editor's test panel or with a real test user. Check a new **ID token**: `role` must be exactly the string `authenticated`. Check a new **API access token**: it must include the namespaced `email` and `email_verified` claims; it does not need a `role` claim.

If the namespace or claim names change, update `AUTH0_EMAIL_CLAIM` and `AUTH0_EMAIL_VERIFIED_CLAIM` in the API environment at the same time. Validate in code; do not scatter string literals.

**Security note:** never trust `email_verified` if it is absent or false. Google normally returns a verified email; Auth0 database users created manually may need `email_verified` set to true. If it is false, `GET /me` returns 403 `EMAIL_NOT_VERIFIED`.

#### Step 4.5 — Enable only Google as the social connection

The team asked for Google only. Leave every other social connection disabled (GitHub, Facebook, Apple, Microsoft, LinkedIn, etc.).

1. Open Google Cloud Console → **Google Auth Platform** (or APIs & Services → OAuth consent screen/Credentials).
   - Branding: app name `CAVA`; support email; authorized domain `auth0.com` if using Auth0's redirect domain (the Auth0 docs use `auth0.com` for the consent screen; use the custom domain instead if you add one later). User type: External. For a pilot in Testing mode, add the team's Google addresses as test users.
   - Audience/Scopes: basic profile and email only (`openid`, `profile`, `email`). Do not request Gmail, Drive or other Google API scopes.
   - Clients → Create Client → Application type **Web application**.
   - Authorized JavaScript origins: `https://dev-c2ahg5e8qz7sbd55.jp`
   - Authorized redirect URIs: `https://dev-c2ahg5e8qz7sbd55.jp/login/callback`
   - Create and copy the Client ID and Client Secret.
2. Auth0 Dashboard → **Authentication → Social → Create Connection → Google / Gmail**.
   - Name: `google-oauth2` (or `Google`; this becomes the connection name used in Auth0 logs).
   - Enter the Google Client ID and Client Secret from the step above. Do not use Auth0 developer keys for the deployed or real-user setup; use them only for local testing if needed.
   - Permissions: Basic Profile and email; Extended Profile is optional for name/picture. No extra Google API scopes.
   - In the connection's **Applications** tab, enable `CAVA Web`. If the email/password fallback is also enabled for `CAVA Web`, then Universal Login can show both. To show **only Google**, disable the database connection for this application.
   - Save and click **Try Connection**. Sign in with a test Google account; confirm Auth0 returns email and `email_verified`.
3. Check Auth0 → Authentication → Social: only Google should be on. The other social providers should be off.

**Custom domain later:** if the team adds an Auth0 custom domain, update the Google OAuth client's JavaScript origin and redirect URI to the custom domain, update the SPA's `domain`, and update the Supabase Third-Party Auth Auth0 domain. Do not mix domains between the Auth0 SDK, Google redirect and Supabase.

#### Step 4.6 — Optional email/password fallback for demo accounts

Google-only is the default. If the demo needs driver accounts that are not Google accounts:

1. Auth0 Dashboard → **Authentication → Database → Username-Password-Authentication**.
2. Disable public sign-ups if the option is available; CAVA access is blocked anyway until a profile exists, but closed sign-up is cleaner.
3. For each demo user, create the Auth0 user under **User Management → Users → Create User** with the same email that the CAVA admin will pre-provision, a strong one-time password, and the database connection. Set/verify the email so the access token's `email_verified` is true. Deliver credentials out of band, never in the repo.
4. Enable the database connection for `CAVA Web` only if this fallback is wanted. Otherwise disable it so the login page shows only Google.

The pilot does **not** call the Auth0 Management API from the Node API. If the team later wants the CAVA admin screen to create Auth0 users directly, add an M2M application with minimum `create:users` scope in Phase 3; keep its secret on the server only.

#### Step 4.7 — Confirm the Supabase Third-Party Auth link

1. Supabase Dashboard → **Authentication → Third-Party Auth**. Confirm Auth0 is **ENABLED** and the domain is `dev-c2ahg5e8qz7sbd55.jp` as in the screenshot. Do not recreate it.
2. Confirm the Auth0 ID token from Step 4.4 has `role: "authenticated"` and `sub` equal to the Auth0 user ID (`auth0|...` or `google-oauth2|...`).
3. Supabase maps that ID token to the `authenticated` Postgres role. If the tenant later rotates signing keys, allow up to 30 minutes for Supabase to pick up the change (R13).
4. CAVA's application tables are closed to `anon` and `authenticated` by revoked privileges and RLS (Doc 14). Therefore a direct REST call with an ID token should be **recognised as authenticated but denied table access**. That is the expected safe result. Do not "fix" it by granting table access; CAVA uses the Node API.
5. If the team later adds a small RLS-protected read path, write policies against `auth.jwt() ->> 'sub'` matching `profiles.auth0_sub`, and grant only the needed columns/operations. Do not use user-editable metadata for authorization.

**Note on Supabase Auth:** Auth0 and Supabase Auth can coexist in a Supabase project, but CAVA does not use Supabase Auth sign-in, sessions or `auth.users`. Do not create CAVA users in the Supabase Auth dashboard.

### 5. How CAVA links an Auth0 identity to a CAVA user

Admin pre-provisions a CAVA user by email and role (API-003). That row has `auth0_sub = NULL` and shows **"Not signed in yet"** in User management. The person then signs in through Auth0 with the same verified email.

```text
resolve_profile(jwt):
  verify signature via Auth0 JWKS for issuer/domain
  require iss == AUTH0_ISSUER
  require AUTH0_AUDIENCE in jwt.aud
  require alg == RS256 and exp > now and nbf (if present) <= now
  sub = jwt.sub
  BEGIN
    p = SELECT * FROM profiles WHERE auth0_sub = sub FOR UPDATE
    IF p exists:
        IF NOT p.is_active: error 403 USER_DISABLED
        RETURN p
    IF email claim missing: error 403 EMAIL_CLAIM_MISSING
    IF email_verified claim is not true: error 403 EMAIL_NOT_VERIFIED
    p = SELECT * FROM profiles WHERE lower(email) = lower(claim.email) FOR UPDATE
    IF no p: error 403 USER_NOT_PROVISIONED
    IF p.auth0_sub IS NOT NULL and p.auth0_sub <> sub:
        error 409 ACCOUNT_LINK_CONFLICT
    IF NOT p.is_active: error 403 USER_DISABLED
    UPDATE profiles SET auth0_sub = sub, linked_at = now(), updated_at = now(),
           version = version + 1 WHERE id = p.id AND auth0_sub IS NULL
    INSERT audit_events(action='user.identity_linked', ...)
    COMMIT
    RETURN updated p
  END
```

Rules:
- The email must be **verified** by Auth0. A self-created password account with an unverified email cannot claim a pre-provisioned profile.
- One Auth0 `sub` maps to one CAVA profile. One email maps to one profile. Conflicts are refused, never merged automatically. To resolve a genuine conflict, an operator inspects both identities and clears/updates the link with an audited SQL step; do not add a public "merge" endpoint.
- If an admin changes a user's email after link, the `auth0_sub` still identifies the person; the email column is contact/display only. Changing email does not change `sub`.
- Disabling a profile blocks the next REST request immediately and closes its WebSocket on the instance where the admin made the change. Role changes take effect on the next request. The Auth0 session may remain until it expires or the operator blocks the Auth0 user; CAVA access is already gone.
- On first login, `full_name` comes from the CAVA profile. The API may update it from Google's `name` only if the profile name is blank; otherwise the admin's value wins.
- A driver's vehicle comes from `vehicles.driver_user_id`, not from Auth0 metadata. Only an admin can change it (API-005).

### 6. API validation rules

| Check | Required value | Failure |
| --- | --- | --- |
| Signature | Valid Auth0 JWKS key with matching `kid`, `alg = RS256` | 401 `TOKEN_INVALID` |
| Issuer | Exact `AUTH0_ISSUER`, normally `https://dev-c2ahg5e8qz7sbd55.jp/` (trailing slash depends on discovery document; compare exact string) | 401 `TOKEN_INVALID` |
| Audience | Array or string containing `AUTH0_AUDIENCE` | 401 `TOKEN_INVALID` |
| Expiry / not-before | `exp > now − 30 s` leeway; `nbf <= now + 30 s` | 401 `TOKEN_EXPIRED` / `TOKEN_INVALID` |
| Algorithm | Allow-list `RS256` only | 401 `TOKEN_INVALID` |
| Profile | Active `profiles` row linked by `auth0_sub` | 403 as above |
| Role | Endpoint's role set | 403 `FORBIDDEN` |
| Ownership | Driver's linked vehicle and own order | 404 `NOT_FOUND` |

- JWKS URL: from the tenant's discovery document, normally `https://dev-c2ahg5e8qz7sbd55.jp/.well-known/jwks.json`. Cache keys in memory; refetch on unknown `kid` with rate limiting (not more than once per minute). Do not hard-code a single key.
- Do not verify Auth0 tokens with an HS256 shared secret. Do not accept `none`.
- The API ignores any CAVA-looking role claim in the token. Role always comes from Postgres.
- Every request re-reads the profile (indexed by `auth0_sub`) or uses a very short cache invalidated on admin change; for the pilot, read from Postgres per request so disable is immediate.

### 7. Browser flow (Next.js static SPA)

```mermaid
sequenceDiagram
    actor U as User
    participant SPA as Next.js SPA
    participant A0 as Auth0 Universal Login
    participant G as Google
    participant API as CAVA API
    participant DB as Postgres

    U->>SPA: Open /
    SPA->>SPA: Auth0Provider init (PKCE, refresh rotation)
    U->>SPA: Continue with Google
    SPA->>A0: /authorize (code + PKCE, audience=CAVA API)
    A0->>G: Google consent / account choice
    G-->>A0: verified identity
    A0->>A0: Post-Login Action adds role to ID token, email claims to access token
    A0-->>SPA: redirect to /callback with code
    SPA->>A0: exchange code + verifier for tokens
    SPA->>API: GET /me with access token
    API->>A0: JWKS keys (cached)
    API->>DB: resolve profile, link sub on first verified login
    API-->>SPA: role, profile, linked vehicle
    SPA->>SPA: route to /dashboard, /drive or /no-access
```

- `Auth0Provider` config (pseudo-code, exact package API may differ by version):
```tsx
<Auth0Provider
  domain={process.env.NEXT_PUBLIC_AUTH0_DOMAIN!}
  clientId={process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID!}
  authorizationParams={{
    redirect_uri: `${window.location.origin}/callback`,
    audience: process.env.NEXT_PUBLIC_AUTH0_AUDIENCE!,
    scope: "openid profile email offline_access",
  }}
  useRefreshTokens
  cacheLocation="localstorage"
>
```
- `cacheLocation="localstorage"` keeps the refresh token and session across reloads, which matters for drivers. Auth0 warns that localStorage is readable by injected JavaScript (R14). The pilot reduces this risk with a strict CSP, no third-party scripts, no `dangerouslySetInnerHTML`, short access tokens, rotating refresh tokens and reuse detection (R15). OQ-37 keeps the alternative (memory-only, re-login on reload) open.
- Login button: `loginWithRedirect({ authorizationParams: { connection: "google-oauth2" } })` if the tenant's connection name matches; otherwise omit `connection` and let Universal Login show the only enabled connection.
- Sign out: `logout({ logoutParams: { returnTo: window.location.origin } })`. Close the WebSocket first. Auth0 logout ends the Auth0 session; CAVA has no server session to clear.
- Token retrieval for every API call: `getAccessTokenSilently()`; for WebSocket auth, fetch a fresh token at connect/reconnect. Do not read tokens from URLs, React props, or CAVA-owned localStorage keys.
- No Auth0 client secret, Management API secret, or Supabase service key is present in the browser bundle. Only `NEXT_PUBLIC_AUTH0_DOMAIN`, `NEXT_PUBLIC_AUTH0_CLIENT_ID`, `NEXT_PUBLIC_AUTH0_AUDIENCE`, API URL and WS URL are public.

### 8. WebSocket authentication

- Client opens `wss://<api>/api/v1/ws`, then sends `{ "type": "auth", "token": "<access token>" }` as the first message within 5 seconds.
- Server runs the same verification and profile resolution as REST. It chooses the room: workspace for admin/coordinator, `driver:{vehicleId}` for a driver with a linked vehicle. A driver with no linked vehicle receives only its own `hello` and `resync.required`; no workspace events.
- Invalid/expired token → close 4401; no/invalid profile → 4403; timeout → 4408; relink/role/disable → EVT-012 and close 4003. Details: Document 16.
- The socket URL never contains a token. Server logs never contain the auth frame token.

### 9. RBAC enforcement map

| Capability | API | Admin | Coordinator | Driver | Server guard |
| --- | --- | --- | --- | --- | --- |
| Own profile | API-001 | Yes | Yes | Yes | Any active profile |
| List/create/edit users | API-002–004 | Yes | No | No | `requireRole("admin")` |
| Link driver to vehicle | API-005 | Yes | No | No | `requireRole("admin")` |
| Vehicles list/add/edit | API-010–012 | Yes | Yes | No | `requireRole("admin","coordinator")` |
| Orders list/add/edit/delete | API-020–023 | Yes | Yes | No | `requireRole("admin","coordinator")` |
| Suggest/move/discard/confirm/compare | API-030–036 | Yes | Yes | No | `requireRole("admin","coordinator")` |
| Plan read | API-031–032 | Yes | Yes | No | `requireRole("admin","coordinator")` |
| Route and trace | API-040–041 | Any | Any | Own confirmed only | Role + `vehicle.driver_user_id = profile.id` + active confirmed plan |
| Driver stops | API-050 | No | No | Yes | `requireRole("driver")`; query by own linked vehicle |
| Mark delivered | API-051 | Yes | Yes | Own assigned only | Role; for driver, order on active plan for linked vehicle |
| Report breakdown | API-052 | Any | Any | Own vehicle only | Role; driver ownership check |
| Mark repaired | API-053 | Yes | Yes | No | `requireRole("admin","coordinator")` |
| Dashboard | API-060 | Yes | Yes | No | `requireRole("admin","coordinator")` |
| Audit | API-061 | Yes | No | No | `requireRole("admin")` |
| Health | API-070–071 | Public | Public | Public | No auth, no PII |

A driver calling a coordinator endpoint gets 403 `FORBIDDEN`. A driver calling a route/delivery for another vehicle gets 404 (out of scope). Admin/coordinator access is workspace-wide because the pilot has one workspace (D-09).

### 10. Environment variables

| Variable | Where | Secret? | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_AUTH0_DOMAIN` | Web build (Vercel project env, Production) | No | `dev-c2ahg5e8qz7sbd55.jp` |
| `NEXT_PUBLIC_AUTH0_CLIENT_ID` | Web build | No | Auth0 SPA client ID |
| `NEXT_PUBLIC_AUTH0_AUDIENCE` | Web build | No | Same as `AUTH0_AUDIENCE` |
| `NEXT_PUBLIC_API_URL` | Web build | No | API base URL including `/api/v1` |
| `NEXT_PUBLIC_WS_URL` | Web build | No | `wss://<api-host>/api/v1/ws` |
| `AUTH0_DOMAIN` | API (Render web service) | No | Tenant domain without scheme, or full issuer URL; be consistent in code |
| `AUTH0_ISSUER` | API | No | Exact issuer from discovery, usually `https://dev-c2ahg5e8qz7sbd55.jp/` |
| `AUTH0_AUDIENCE` | API | No | Auth0 API identifier |
| `AUTH0_EMAIL_CLAIM` | API | No | `https://cava.innoventix.app/claims/email` |
| `AUTH0_EMAIL_VERIFIED_CLAIM` | API | No | `https://cava.innoventix.app/claims/email_verified` |
| `DATABASE_URL` | API | **Yes** | Supabase Postgres pooled connection string |
| `REDIS_URL` | API | **Yes** | Render Key Value internal URL |
| `CORS_ORIGIN` | API | No | Exact Vercel production origin(s), comma-separated; add preview only when tested |
| `PORT` | API | No | Render supplies it; default 8787 locally |
| `LOG_LEVEL` | API | No | `info` in deployed; `debug` locally |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Web or API only if direct Data API test is enabled | No (publishable is public) | Not used for normal CAVA data access; never use `service_role` in browser |

No `SUPABASE_SERVICE_ROLE_KEY` in the browser. No Auth0 client secret in the web app. No Auth0 Management API secret in Phase 1.

### 11. Auth0 tenant checklist (mark in team records)

- [ ] Tenant domain matches `dev-c2ahg5e8qz7sbd55.jp` and OIDC discovery URL returns valid issuer/JWKS.
- [ ] Tenant signing algorithm is RS256, not HS256 or PS256.
- [ ] API `CAVA API` exists with identifier = `AUTH0_AUDIENCE`; token expiry 900 s; offline access enabled.
- [ ] SPA `CAVA Web` exists; callback/logout/web-origin URLs match local and the Vercel production host exactly; no wildcards.
- [ ] Refresh token rotation enabled; implicit and password grants disabled.
- [ ] Post-Login Action deployed on Login flow: ID token `role: authenticated`; access token namespaced email + email_verified.
- [ ] Google OAuth client created; redirect URI = `https://dev-c2ahg5e8qz7sbd55.jp/login/callback`; JS origin = `https://dev-c2ahg5e8qz7sbd55.jp`.
- [ ] Google connection enabled for `CAVA Web`; all other social connections disabled.
- [ ] Email/password database connection disabled (Google-only) or deliberately enabled for fallback; public sign-up closed.
- [ ] Supabase Third-Party Auth Auth0 integration still shows ENABLED with the same domain.
- [ ] A test Google user pre-provisioned as coordinator signs in and reaches `/dashboard`.
- [ ] A test Google user with no CAVA profile signs in and sees `/no-access`.
- [ ] A driver opens `/drive` and sees only own stops; another vehicle ID returns 404.
- [ ] Disabling a profile makes the next API call return 403 `USER_DISABLED`.

### 12. Common problems and fixes

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Auth0 login says redirect URI mismatch | SPA callback or Google OAuth redirect differs by origin, port, slash or custom domain | Match the exact URL in Auth0 SPA settings and Google OAuth client; no trailing slash surprises |
| API returns 401 `TOKEN_INVALID` | Audience is SPA client ID instead of API identifier, or issuer mismatch, or token expired | Request access token with `audience = AUTH0_AUDIENCE`; compare `iss` with discovery; refresh token |
| First `/me` returns 403 `EMAIL_CLAIM_MISSING` | Post-Login Action missing/not deployed or wrong namespace | Deploy Action on Login flow; update API env claim names |
| Supabase says invalid JWT or role anon | Sent access token instead of ID token, or Action not adding literal `role` to ID token, or key rotation pending | Use ID token for Supabase; verify claim; wait up to 30 min after rotation; check RS256 |
| Signed in, but `/me` returns `USER_NOT_PROVISIONED` | No CAVA profile with that email | Admin adds user with same email; then user retries |
| `ACCOUNT_LINK_CONFLICT` | Email already linked to another Auth0 `sub` | Operator checks identities; never auto-merge |
| Works after refresh but not from Google button | Wrong `connection` name passed to redirect | Omit `connection` and rely on the only enabled social connection, or use exact Auth0 connection name |
| Driver sees old stops after relink | Socket stayed on old room | Client must handle EVT-012/close 4003: reconnect + REST resync; server closes old socket |
| Sign-in loop on `/callback` | Callback URL not allowed, state/nonce issue, or localStorage blocked in private mode | Check Auth0 logs (Monitoring → Logs); test normal browser profile; verify callback page |

## Decisions

| ID | Decision |
| --- | --- |
| D-06 | Auth0 is the identity provider; Node API verifies access tokens and reads CAVA role from `profiles`. |
| D-11 | Only Google is enabled as an Auth0 social connection; optional database fallback for demos. |
| D-52 | Supabase Third-Party Auth uses the ID token with literal `role: "authenticated"`; CAVA API uses the API access token. |
| D-53 | Admin pre-provisions CAVA users; first verified sign-in binds `auth0_sub`. No Auth0 Management API in the pilot. |
| D-54 | Supabase Data API remains closed for app tables; Auth0 integration is verified but not used for normal browser data access. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-42 | The Action's namespaced `email_verified` claim is present in API access tokens. |
| A-50 | The tenant allows first-party SPAs to use refresh token rotation on the Free plan. |
| A-51 | Google OAuth in Testing mode with listed test users is enough for the pilot; no Google verification is needed for basic profile/email scopes. |
| A-52 | Test drivers can use separate Google accounts or Auth0 database demo accounts. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-58 | Is the real Render API URL fixed yet? | Use `https://cava-api.onrender.com/api/v1` as placeholder and update Auth0 API identifier before deploy. |
| OQ-59 | Should the team add an Auth0 custom domain? | No for pilot. |
| OQ-60 | Is email/password fallback wanted for demo drivers? | Optional; configure only if separate Google accounts are awkward. |
| OQ-61 | Should admin account creation later call Auth0 Management API? | Phase 3 extension; server-only M2M credentials. |
| OQ-62 | Which Auth0 tenant region/ID is behind the `.jp` domain for local CLI config? | Use the dashboard domain and do not guess CLI tenant values; verify OIDC discovery first. |

## Done checklist

- [x] Current Supabase Auth0 integration state from the screenshot is recorded and preserved.
- [x] Auth0 tenant, API, SPA, Action, Google and optional database setup steps are complete.
- [x] Access token vs ID token usage is explicit and matches Supabase's documented requirement.
- [x] First-login linking and conflict rules protect pre-provisioned roles.
- [x] RBAC is mapped to every endpoint and WebSocket.
- [x] Environment variables and troubleshooting are listed.
- [x] No Supabase Auth sign-in remains in the CAVA flow.

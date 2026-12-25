# 18 — Security and privacy

## Purpose

Name what can go wrong and state how CAVA blocks or limits it.

## Depends on

Documents 14–17.

## Main content

### Security goals

1. Only active CAVA users with the right role can act.
2. A driver sees only their own vehicle and stops.
3. No one can confirm or store an overloaded plan.
4. Tokens, secrets and personal data do not leak through URLs, logs, bundles or WebSocket rooms.
5. Auth0–Supabase integration is used the way both vendors document, without opening tables to the browser.

### Trust boundaries

```mermaid
flowchart LR
    B[Browser<br/>untrusted] -->|Auth0 OIDC| A0[Auth0<br/>trusted identity]
    B -->|Bearer token + REST/WSS| API[CAVA API<br/>trusted policy point]
    API -->|SQL with server secret| DB[(Supabase Postgres)]
    API -->|cache| KV[(Render Key Value)]
    B -.->|ID token, denied by default| SDB[(Supabase Data API)]
```

Everything from the browser is untrusted input. Auth0 proves identity, not CAVA permission. The API is the policy point for data and workflows.

### Threat and control register

| ID | Threat | Impact | Control | Test |
| --- | --- | --- | --- | --- |
| T-01 | Forged or altered JWT | Impersonation | Verify RS256 signature via Auth0 JWKS, exact issuer, audience contains API identifier, expiry/nbf with small leeway; algorithm allow-list; no HS256/`none` | TC-002 |
| T-02 | Token from another app/audience used on CAVA API | Confused deputy | Separate Auth0 API audience; never accept ID token as API bearer; check `aud` | TC-002 |
| T-03 | Expired access token replay | Short window of access | 15-minute API access token; refresh rotation; server checks exp on every request and WS auth | TC-002, TC-060 |
| T-04 | Role escalation by changing request body or Auth0 metadata | Coordinator/driver becomes admin | Role read only from `profiles.role`; never from request or token custom claim; server `requireRole` | TC-005, TC-008 |
| T-05 | Driver accesses another vehicle's stops/route/order by changing an ID | Privacy breach | Ownership check against `vehicles.driver_user_id`; out-of-scope returns 404; WebSocket room assigned by server | TC-007, TC-008, TC-060 |
| T-06 | Driver subscribes to workspace or another vehicle room | Data leak | No client subscribe message; rooms fixed at auth; driver `plan.confirmed` payload built only for own vehicle | TC-060 |
| T-07 | Overload sent directly to API or DB | Unsafe plan | GA repair + move/confirm service checks + DB `CHECK (load_kg <= capacity_kg_snapshot)` + deferred sum trigger; server ignores client-provided load | TC-023, TC-029, TC-032 |
| T-08 | Confirmation tampered with or raced | Two active plans or partial state | Version + input fingerprint + service-date advisory lock + single transaction + partial unique indexes | TC-031–TC-036 |
| T-09 | Stored XSS or injected script steals Auth0 refresh token from SPA storage | Account takeover | Strict CSP (`script-src 'self'`; no unsafe-eval in production; connect-src limited to API, Auth0, self), no `dangerouslySetInnerHTML`, no third-party scripts, React escaping, short access token, refresh rotation with reuse detection, dependency audit | TC-082; manual CSP review |
| T-10 | CSRF | Forced state change | No cookies for API auth; bearer token must be attached by JS; CORS allowlist; JSON content type; no simple cross-site form can set Authorization header | TC-082 |
| T-11 | SQL injection | Data loss/leak | Parameterised queries only; no string-built SQL with user values; Zod validation; least-privilege DB role; error messages do not expose SQL | TC-082 |
| T-12 | Brute force / abuse | Cost, lockout, slow service | Auth0 attack protection and login limits; API rate limits by profile ID; 4 KB body limit; 5 suggest/min; 41-order cap | TC-083 |
| T-13 | WebSocket flood/huge messages | Memory/CPU exhaustion | Max payload sizes; no client subscribe; close slow sockets at 1 MB buffered; heartbeat timeout; per-user connection cap (suggest 3 per tab policy, not enforced by browser, server logs) | TC-060, TC-083 |
| T-14 | Secret leakage in bundle, logs, repo | Full compromise | Secrets only in Render env; public `NEXT_PUBLIC_*` limited to non-secret IDs; no Auth0 client secret; no service_role key; log redaction; `.env*` gitignored; gitleaks or equivalent check | TC-074 |
| T-15 | PII in logs | Privacy harm | Log IDs and counts, never names, addresses, emails, tokens or auth headers; request body logging off; error detail scrubbed | TC-074 |
| T-16 | Auth0 email claim spoof / unverified email claims a pre-provisioned profile | Account takeover | Require `email_verified === true`; exact one-to-one email match; refuse `ACCOUNT_LINK_CONFLICT`; only admin pre-provisions; no auto-merge | TC-004, TC-006 |
| T-17 | Disabled user keeps using a valid token | Former staff access | Active state read from `profiles` on each API request; WS close + EVT-012 on disable; token lifetime 15 min maximum residual | TC-004 |
| T-18 | Stale browser tab overwrites another edit | Data loss | Version checks on every mutation; 409; no last-write-wins for mutable entities; UI reloads | TC-033, TC-036 |
| T-19 | Direct Supabase Data API access with Auth0 ID token | Table exposure | RLS enabled; privileges revoked from `anon`/`authenticated`; service DB credentials only on API; no `service_role` in browser | TC-080 |
| T-20 | Malicious map coordinates or huge numbers | Crashes, bad routes | Finite bounds checks; Zod numeric limits; allowed weight/capacity ranges; graph snap limits; request limits | TC-014, TC-042 |
| T-21 | Third-party outage or account takeover (Auth0, Google, Render, Supabase) | Availability/trust | Vendor-managed security; minimal scopes; no Google API scopes; least-privilege secrets; rotate credentials after demo; monitor Auth0 logs and Render logs | Operational review |
| T-22 | Cache poisoning or lost cache | Wrong draft or blocked work | Redis not authoritative; writes go to Postgres; cache keys include date/plan ID; cache-aside rehydrate; no user input in raw Redis keys without mapping | TC-063 |
| T-23 | Backup/export file leaks | PII exposure | Export is manual, stored outside the repo, access-restricted; delete after restore test; no PII in docs or seed | TC-092 |

### Auth0-specific security controls

- **Tenant signing:** RS256 only. Auth0 HS256 and PS256 are not supported by Supabase third-party auth (R8).
- **Action claims:** ID token gets only the literal `role: "authenticated"` for Supabase; access token custom claims are namespaced. Never put CAVA admin/coordinator/driver roles in a claim the API trusts. If a future version puts roles in tokens, it must re-check the profile or use a revocation strategy.
- **SPA storage:** Auth0 SDK cache in localStorage is accepted for the pilot (R14). Mitigations: strict CSP, no third-party scripts, dependency lock and review, short access token lifetime, refresh token rotation with reuse detection (R15), and no CAVA code copying tokens into other storage. Residual risk: a same-origin XSS could steal the session. For a production rollout, move to a BFF with HttpOnly cookies or memory-only tokens with silent auth, and evaluate the browser support trade-off.
- **Google OAuth:** own Google Cloud OAuth client, only basic profile/email scopes, redirect URI exactly the Auth0 tenant callback. No Google API tokens are requested or stored by CAVA. Do not use Auth0 developer keys for public deployment.
- **Email/password fallback:** if enabled, public sign-up is off; operator creates accounts with strong random passwords; sharing happens out of band. Auth0 attack protection should stay on.
- **Auth0 logs:** use Auth0 Monitoring logs to investigate failed logins. Auth0 logs contain user email; do not export them into CAVA logs.
- **Social connections:** only Google enabled, as requested. Recheck before demo that no other social connection is on for `CAVA Web`.

### Supabase-specific security controls

- **Third-Party Auth setup:** Auth0 integration enabled; only ID tokens with `role: "authenticated"` and valid signature are accepted by Supabase APIs (R8, R13).
- **Tables closed:** `ENABLE ROW LEVEL SECURITY` on all tables; `REVOKE ALL` from `anon` and `authenticated`; no permissive policies. The browser should never hold the direct Postgres connection string or a service role key. See Doc 14.
- **API DB role:** server-only connection with only the privileges it needs (SELECT/INSERT/UPDATE on app tables, no DDL; migrations run from a separate operator connection). Prefer a dedicated login role to using a superuser for application traffic. Verify Supabase pooler compatibility at build start.
- **Future RLS policies:** use `profiles.auth0_sub = auth.jwt()->>'sub'`. Never use `user_metadata` for role decisions. Grant columns, not whole tables, to `authenticated`. Test any new policy with TC-080 before enabling.
- **Supabase project keys:** the publishable key is not a secret but is unnecessary in the web bundle for normal operation. Never expose `service_role`. Rotate database password if it appears in a log or shared file.

### API controls

- Auth runs before validation and before body-specific error messages, so unauthenticated callers cannot probe business rules.
- Every query uses parameter binding. Dynamic sort/order fields come from a fixed allow-list, never raw user input.
- All state changes with versions use a transaction and `UPDATE ... WHERE version = $expected`; zero rows updated → re-read and return 409.
- Confirm/move recompute loads from current `orders.weight_kg`, not from the request body. Vehicle eligibility and status are locked and re-read inside the transaction.
- Input limits: JSON body 64 KB; note fields ≤ 300 chars; array/object depth limited by schema; Zod strips unknown keys or rejects them (`strict()` for writes).
- CORS: exact origins; no `*` with credentials; `Vary: Origin`. API requires `Authorization`, so CSRF by form post is not possible. No auth cookies.
- Rate limits: key by `profile.id` after auth, by IP only for pre-auth fallback; 429 with `Retry-After`. Redis outage falls back to in-process limiter; log the degradation.
- Error responses: stable machine code, plain message, safe details. Never include stack traces, SQL, connection strings or other users' data. For out-of-scope driver resources, return 404.
- Readiness/liveness: no secrets, no version of dependencies beyond a safe build version, no query details.
- Request IDs: random UUID per request; use in logs and error body; do not accept client-supplied request IDs as trusted.

### WebSocket controls

- Auth frame token is never logged. Room assignment is server-side from the profile.
- The server does not broadcast workspace payloads to driver sockets and then rely on the browser to filter. Driver payloads are built from own-vehicle data only.
- Close codes: 4401 auth invalid, 4403 forbidden/profile, 4408 timeout, 4400 malformed, 4003 resync/relinked. Clients reconnect with backoff; repeated 4403 stops reconnect and shows no-access.
- Size limits: 8 KB inbound auth frame, 4 KB other inbound, 16 KB application events. Drop/close if exceeded.
- CORS does not apply to WebSockets; the browser Origin header is checked against the CORS allowlist during the WS upgrade. Reject unknown origins.
- One API instance means the hub is in-process. If scaled, add Redis pub/sub and re-evaluate room security.

### Privacy

- **Data collected about a user:** email, name, role, optional phone, Auth0 subject, linked vehicle, actions and timestamps. Google sign-in supplies email/name; CAVA requests only `openid profile email`.
- **Data collected about an order:** order code, service date, customer name, address text, coordinates, weight, optional window, status, assigned vehicle, delivered timestamp/actor. No customer phone, email or payment data.
- **Purpose:** planning, delivery coordination, audit and safety. No marketing, profiling or sale.
- **Minimisation:** customer data appears only on coordinator order views and the owning driver's own stops. Drivers do not receive other vehicles' customer data.
- **Retention:** pilot data kept for the project period; audit kept for review; manual deletion/reset by operator between demo cohorts. State a real retention period before any production use. Supabase Free projects can be paused; data stays stored by Supabase while paused (R6).
- **Access and correction:** admin can correct CAVA profile and order data. Auth0 identity data is changed in Auth0. Account deletion requires unlink/delete of the CAVA profile plus Auth0 account removal; for pilot, operator does this manually.
- **India context:** the brief targets Indian users. The Digital Personal Data Protection Act, 2023 may apply to a real deployment. This document is not legal advice. Before a real pilot with customer data, the team should confirm notice, consent basis, retention and grievance contact. Mark as open question.
- **Subprocessors:** Auth0 (authentication), Google (federated login), Vercel (static web hosting), Render (API and cache hosting), Supabase (database hosting). Free-tier regions may matter for latency and data location; confirm regions before real customer data. No paid traffic or analytics service is used.
- **Backups:** no automatic backups are assumed on free tiers. Manual backup files contain personal data and need access control and deletion (TC-092).
- **Demo data:** use fictional customer names and addresses in the seed (Doc 28). Do not load real customer records for the demo.

### Logging redaction list

Never log: `Authorization` header, access/ID/refresh tokens, Auth0 auth frame, `DATABASE_URL`, `REDIS_URL`, passwords, full email, full address, customer name. Allowed: request ID, profile UUID, role, route template (not raw query string with PII), status code, duration, error code, entity IDs, counts. If a query parameter can contain search text, log only that it was present.

### Security testing in the suite

- TC-002, TC-003 (token validation, signout)
- TC-004–TC-008 (role and ownership)
- TC-052, TC-060 (breakdown ownership, WS isolation)
- TC-074 (error envelope + log redaction)
- TC-080–TC-083 (RLS deny, IDOR, injection/CORS, rate limits)
- TC-093 (seed contains no real PII or secrets)
- Pre-demo checklist: CSP header present; no `NEXT_PUBLIC_*` secret; CORS exact origin; Supabase integration in sync with Auth0 domain; Google connection only; Auth0 Action claims correct; test users do not include real customer data.

### Known residual risks (accepted for pilot)

1. Auth0 SDK tokens in localStorage can be stolen by same-origin XSS. CSP and coding rules reduce but do not remove this risk.
2. Free-tier services may sleep, restart or be unavailable; no uptime SLA.
3. Single API instance is a single point of failure; free hosting does not provide high availability.
4. Admin's CAVA account creation does not create an Auth0 login; operators must ensure Auth0 access exists for password accounts or use Google.
5. Browser memory and device security are outside CAVA's control; a shared driver phone can show stops until sign-out.
6. No legal privacy review has been done.
7. Supabase Third-Party Auth key rotation may take up to 30 minutes; an immediate rotation can cause temporary token rejection.

## Decisions

| ID | Decision |
| --- | --- |
| D-55 | Security checks live in the API, with DB constraints as a second line and RLS deny-by-default for direct access. |
| D-56 | Tokens are sent only in the Authorization header or WS auth frame; never in URLs or logs. |
| D-57 | Demo seed uses fictional customer data only. |
| D-58 | CSP and dependency review are release-blocking checks for the frontend. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-53 | Auth0 and Supabase TLS and at-rest encryption meet the pilot's needs under their standard terms. |
| A-54 | The pilot handles no payment, health or government ID data. |
| A-55 | One workspace means cross-tenant isolation is not needed in the pilot. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-63 | What retention period and privacy notice will apply to real customer data? | Fictional demo data only until decided. |
| OQ-64 | Will the team move to a backend-for-frontend with HttpOnly session cookies before production? | Recommended for production; not in pilot. |
| OQ-65 | Which Supabase and Render regions hold the data? | Choose closest to users; record before real data. |
| OQ-66 | Who is the privacy contact for a real pilot? | Not assigned yet. |

## Done checklist

- [x] Threats map to concrete controls and tests.
- [x] Auth0 and Supabase token roles are handled correctly.
- [x] Driver isolation is enforced in REST and WebSocket.
- [x] PII handling, logging redaction and retention are addressed.
- [x] Residual risks and legal open questions are stated plainly.

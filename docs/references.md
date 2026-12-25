# References and source register

**Checked:** 24 December 2026. Free tiers, dashboards and library APIs change. Recheck the linked pages before deployment and before the demo.

## 1. Project sources

| ID | Source | Used for | Limit |
| --- | --- | --- | --- |
| S1 | Team brief, "CAVA: documentation plan and master prompt" and "CAVA: the complete idea, end to end" (25 December 2026, supplied in chat) | Problem, roles, hard rules, 28-document list, P1/P2 quotes, demo weights, scope conflict, design direction | Full Assignments 1–5 were not attached; only excerpts in the brief are used |
| S2 | Screenshot of Supabase Dashboard → Authentication → Third-Party Auth (supplied in chat) | Auth0 integration status **ENABLED**, Auth0 Domain Name `dev-c2ahg5e8qz7sbd55.jp` | A screenshot shows one page at one time; it does not prove token claims, Auth0 signing keys, Google setup or RLS |
| S3 | Team follow-up instruction to use Auth0 with Supabase and only Google as the social provider | D-06, D-11, Document 17 | No separate written policy or contract was supplied |

**Assignments 1–5:** not present in the workspace or chat. Document 02 uses only the P1 and P2 quotes that appear in S1. Nothing is attributed to the full assignments beyond the scope statement quoted in S1.

## 2. External references

| ID | Reference | Facts used in these docs | Checks / limits |
| --- | --- | --- | --- |
| R1 | Render, "Deploy for Free" — https://render.com/docs/free | Free web service 0.1 CPU / 512 MB; sleeps after 15 min without inbound HTTP or new WS messages; wakes in about 1 minute; 750 free instance hours per workspace per month; ephemeral filesystem; only web services, static sites, Postgres and Key Value have free instances (no free background worker or cron); free Key Value is in-memory only; free Render Postgres expires after 30 days | Outbound bandwidth and build-minute allowances not confirmed for the current workspace; log retention not confirmed |
| R2 | Render, "Render Key Value" — https://render.com/docs/key-value | Redis-compatible managed store; new instances run Valkey 8; free plan has no persistence; persistence modes; `allkeys-lru` recommended for caches; internal URL same-region; external access disabled by default | Exact connection limits are in R3, not this page |
| R3 | Render, "Compute Plans" (Key Value tab) — https://render.com/docs/compute-plans?tab=key-value | Key Value Free: 25 MB RAM, 50 connections | Plan table only; no performance guarantee |
| R4 | Render changelog, "Free web services now remain active while receiving WebSocket messages" (24 Feb 2026) — https://render.com/changelog/free-web-services-now-remain-active-while-receiving-websocket-messages | Inbound WebSocket messages count as traffic for the 15-minute spin-down rule | Does not promise socket stability under all networks or long idle periods |
| R5 | Supabase, "About billing on Supabase" — https://supabase.com/docs/guides/platform/billing-on-supabase | Free plan: 2 active projects, 500 MB database, 5 GB egress, 1 GB storage, Realtime quotas; add-on list | Does not list every operational limit (CPU, connection pooling limits); pricing snippets mention no automatic backups on Free, verify in project dashboard |
| R6 | Supabase, "Project Pausing" / Free project pausing FAQ — https://supabase.com/docs/guides/platform/free-project-pausing and https://supabase.com/kb/faqs/platform/free-project-pausing | Free projects pause after a week of low database activity; email warnings; restore from dashboard | Does not define "sufficient activity" exactly; do not rely on a fixed ping |
| R7 | Supabase, "Realtime Limits" — https://supabase.com/docs/guides/realtime/limits | Supabase Realtime free plan connection/message limits (context only; CAVA does not use Supabase Realtime for app events) | Not used for CAVA WebSocket capacity planning |
| R8 | Supabase, "Auth0 third-party auth" — https://supabase.com/docs/guides/auth/third-party/auth0 | Add Auth0 integration; Auth0 Action must add literal `role: 'authenticated'` to the **ID token**; use the ID token with `createClient(..., { accessToken })`; access tokens strip non-namespaced custom claims, so `api.accessToken.setCustomClaim('role', ...)` does not work; Auth0 HS256 and PS256 not supported | Does not say the team's current integration is correctly configured internally; that needs a live token test |
| R9 | mapcn, "Introduction" and API reference — https://www.mapcn.dev/docs and https://mapcn.dev/docs/api-reference | Copy-paste React map components; built on MapLibre GL; Tailwind + shadcn/ui; `Map` wraps MapLibre setup; `blank` canvas; `styles` prop; theming | API may change; pin and inspect installed component |
| R10 | mapcn, "Installation" — https://www.mapcn.dev/docs/installation | Install with `shadcn@latest add @mapcn/map`; requires Tailwind and shadcn/ui; installs `maplibre-gl` | Docs list `maplibre-gl@^6` in the registry metadata; verify compatibility at install |
| R11 | mapcn, "Routes" — https://www.mapcn.dev/docs/routes | `MapRoute` draws a line; `progress` + `RouteProgress` paints progress; `RouteMarker` at start/end/progress; plain route is straight between points, road-following needs road coordinates | Exact animation timing is CAVA's design, not a mapcn feature |
| R12 | mapcn, "Styling" — https://www.mapcn.dev/docs/styling | React markers/controls use theme classes; WebGL layers (routes, GeoJSON, dots) need literal colour values; CSS variables do not reach WebGL; use `resolvedTheme` | CAVA is dark-only; still pass hex literals |
| R13 | Supabase, "Third-party auth" overview — https://supabase.com/docs/guides/auth/third-party/overview | Asymmetric JWT with `kid`; OIDC discovery; provider signing keys checked periodically, key rotation can take up to 30 minutes; Supabase Auth cannot be disabled | Pricing details on that page are not relied on for the free pilot budget |
| R14 | Auth0, "Auth0 Single Page App SDK" — https://auth0.com/docs/libraries/auth0-spa-js | Authorization Code + PKCE; memory storage by default; localStorage opt-in has XSS risk; rotating refresh tokens need tenant configuration and `offline_access`; refresh tokens lost on page refresh if storage is memory | CAVA chooses localStorage with rotation for the pilot, accepting the documented risk; revisit for production |
| R15 | Auth0, "Refresh Token Rotation" — https://auth0.com/docs/secure/tokens/refresh-tokens/refresh-token-rotation | New refresh token on every exchange; reuse detection revokes the token family; SPA SDK support; offline access must be enabled | Tenant configuration not directly verified from the screenshot |
| R16 | Auth0, "Add Google Login to Your App" — https://auth0.com/docs/authenticate/identity-providers/social-identity-providers/google | Create Google OAuth Web client; authorized JS origin `https://<domain>`; redirect URI `https://<domain>/login/callback`; create Google/Gmail connection with client ID/secret; permissions; Test Connection; custom domains need updated Google URIs | Auth0 developer keys are not suitable for a real deployment; Google Cloud console labels may shift over time |
| R17 | Auth0, "Create Custom Claims" — https://auth0.com/docs/secure/tokens/json-web-tokens/create-custom-claims | Custom claim limits; access tokens with an API audience cannot have private non-namespaced claims; namespacing required; some OIDC claims restricted | Exact claim behaviour should be checked by decoding a test token |
| R18 | Auth0, Login trigger docs — https://auth0.com/docs/customize/actions/flows-and-triggers/login-flow and https://auth0.com/docs/secure/tokens/json-web-tokens/create-custom-claims | `onExecutePostLogin` can set ID-token and access-token custom claims; roles example; Actions must be deployed on the Login flow | Not verified in the team's tenant |
| R19 | Supabase, "User sessions" — https://supabase.com/docs/guides/auth/sessions | Supabase Auth token/session behaviour (checked while evaluating the earlier Supabase Auth option; not used for CAVA sign-in) | Kept for context only |
| R20 | Auth0, "Pricing" — https://auth0.com/pricing | Free plan: up to 25,000 MAU, unlimited social connections, 1 custom domain, no credit card | Plan terms can change; enterprise/M2M specifics not verified |
| R21 | Supabase changelog, "Add custom OIDC providers for third-party auth from the Dashboard" (17 Nov 2026) — https://supabase.com/changelog/custom-oidc-third-party-auth | Context that Supabase accepts asymmetric OIDC issuers and JWKS via discovery; Auth0 remains a first-class provider (R8) | Not needed for the already-enabled Auth0 integration |
| R22 | OSMnx documentation, "Getting Started" — https://osmnx.readthedocs.io/en/stable/getting-started.html | OSMnx downloads street networks from OpenStreetMap via Overpass (or reads extracts) and models routable graphs; Python tool for offline data preparation | License, area selection and runtime conversion are CAVA's responsibility; OSM attribution required |
| R23 | Vercel, "Limits" — https://vercel.com/docs/limits | Hobby limits: 100 deployments created per day, 45-minute build time per deployment, 100 MB static file upload limit for CLI deployments (1 GB Pro), 2,048 routes per deployment, 64 GB disk; build rate limit examples | The page does not list a numeric Hobby bandwidth allowance; check fair-use terms and dashboard usage for the team's project |
| R24 | Vercel, "Environment variables" — https://vercel.com/docs/environment-variables | `NEXT_PUBLIC_` values in Next.js client code are replaced at build time; changing a variable requires redeploying; variables are scoped to Production, Preview and Development environments | Exact dashboard labels can change; use the current project UI |
| R25 | Vercel, "Hobby plan" — https://vercel.com/docs/plans/hobby | Hobby plan overview and links to limits; team should confirm Hobby plan terms for a non-commercial pilot before demo | Included usage and plan terms can change; not verified in the team's Vercel account |

## 3. Facts not verified

These must not be presented as settled until checked by the team:

1. The team's Auth0 tenant actually signs with **RS256** (not HS256 or PS256) and its OIDC discovery/JWKS URL works from the API and Supabase.
2. The exact Auth0 issuer string for `dev-c2ahg5e8qz7sbd55.jp` (trailing slash and domain form), the final Render API hostname used as the Auth0 API audience and the final Vercel production hostname used in callback/logout/web-origin URLs.
3. Auth0 Post-Login Action in the team's tenant, its namespace, and whether Google or database users return `email_verified: true`.
4. Refresh token rotation, absolute/inactivity lifetimes, grant types and token expiry settings in the team's Auth0 tenant.
5. Google OAuth client IDs/secrets and whether the team uses Auth0 developer keys or its own Google credentials. Do not use developer keys for deployment.
6. Whether the Supabase project's Third-Party Auth integration will accept tokens from this tenant on a live request. The screenshot shows only that Auth0 is enabled.
7. Supabase pooler port/connection mode and compatibility with advisory transaction locks and constraint triggers.
8. Actual Render outbound bandwidth and build-pipeline allowances, and log retention; Vercel Hobby outbound bandwidth/fair-use allowance for the team's project.
9. Render free-service stability with long-lived WebSocket sessions plus application heartbeats.
10. GA speed at 40 orders / 8 vehicles on the 0.1 CPU free instance. The 4 s cap is a guard; performance is unmeasured.
11. mapcn compatibility with the selected Next.js/React/Tailwind/shadcn versions and exact prop names for `MapGeoJSON` paint options.
12. Current stable versions and release dates for Next.js, React, Fastify, `ws`, `jose`, `pg`, `ioredis`, `maplibre-gl`, mapcn and testing tools. Pin them at build start.
13. Google OAuth consent screen testing-mode limits and whether any verification is needed for basic profile/email scopes in the team's region.
14. That the root `vercel.json` `headers` block is applied as expected by Vercel for this project, and that the chosen CSP allows Auth0, API and WebSocket origins without browser errors.
15. Legal privacy obligations under the Digital Personal Data Protection Act, 2023 for a real Indian pilot. Not legal advice; get review before real customer data.
16. The planned evaluation with three dispatch coordinators has not happened. All UAT targets are planned, not results.

## 4. Citation style in these documents

Inline `R#` refers to this page. `S#` refers to project sources (brief, screenshot). `D-##`, `A-##`, `OQ-##`, `C-##` are project decisions, assumptions, open questions and conflicts defined in [README](README.md) and the documents.

## 5. Primary setup links for the team

- Supabase Third-Party Auth page for the project: Supabase Dashboard → Authentication → Third-Party Auth (currently enabled for Auth0, domain `dev-c2ahg5e8qz7sbd55.jp`).
- Auth0 Dashboard: Applications → APIs, Applications → Applications, Actions → Library/Flows, Authentication → Social, Monitoring → Logs.
- Google Cloud Console → Google Auth Platform → Clients / Audience / Data Access.
- Vercel Dashboard: Project `cava-web` → Deployments, Build Logs, Environment Variables, Domains and Usage.
- Render Dashboard: Web Service (`cava-api`), Key Value (`cava-kv`); environment variables and logs. Do not create a Render static site for CAVA.

Exact steps are in [17-auth-and-rbac.md](17-auth-and-rbac.md) and [25-deployment-and-environments.md](25-deployment-and-environments.md).

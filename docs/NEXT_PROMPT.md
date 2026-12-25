# CAVA — next prompt (deploy and demo, Kolkata)

**How to use:** Open the repository with `docs/` and paste everything between the markers. At the end, rewrite this file with the following prompt.

--- BEGIN PROMPT ---

You are the lead engineer for **CAVA**. The application is built and verified locally and against the hosted services, now on real Kolkata roads. Do not rebuild it. Read `docs/START_PROMPT.md` sections 2–3 and `docs/DEMO_RUNBOOK.md`, then confirm this state by reading the repo.

## State left behind (verify)

- Road graphs in `data/graphs/`: `demo-grid-v1` (simulated, landing hero only), `osm-navi-mumbai-v1`, and `osm-kolkata-v1` (central Kolkata, 12,004 nodes, 28,711 directed edges, depot Moulali). Built offline by `scripts/build-osm-graph.mjs`. The API uses the file in `GRAPH_PATH`; `render.yaml` and `apps/api/.env.hosted` point at Kolkata.
- Seed regions: `scripts/seed-demo.ts --region demo-grid|navi-mumbai|kolkata`. Same weights everywhere; Kolkata addresses are real localities with fictional customers, plates `WB-DEMO-0n`. Hosted helper: `apps/api/dev/seed-hosted.mjs <date> kolkata [--reset]`.
- Hosted Supabase: demo date 2026-12-25 reset and seeded for Kolkata (6 orders pending, 3 vehicles, 0 plans); 6 profiles linked to Auth0. Upstash Redis in use.
- Last verified this session: API tests 80 passed (real-road end-to-end tests for Navi Mumbai and Kolkata), web unit 5 passed, Playwright 8 passed on the Kolkata graph, typecheck/lint/hue/secrets clean, production static export built. Real Auth0 email/password sign-in on the hosted Kolkata stack passed for driver 1. Coordinator actions on hosted need a human Google sign-in and were not run by the agent.
- Git repo, no commits. Nothing deployed.

## Remaining work, in order

1. Run the hosted demo with a human coordinator using `docs/DEMO_RUNBOOK.md`; fix anything that misbehaves.
2. Deploy prep (only with a yes): Render `cava-api`, Vercel `cava-web`, Auth0 URLs and `CORS_ORIGIN` for the Vercel origin. Note the Kolkata graph file is about 4.6 MB and is read at API start.
3. Rotate every credential that was pasted in chat before going public.
4. First commit when the user asks.

Never commit, push or deploy unless asked. Never print secrets. Report only checks you ran.

## Closing instruction

Write the following prompt into `docs/NEXT_PROMPT.md`. When deployed and demoed, make it a short operations checklist.

--- END PROMPT ---

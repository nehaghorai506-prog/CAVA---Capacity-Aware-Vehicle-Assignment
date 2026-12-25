// Creates the demo driver users in Auth0 through the Management API (official endpoint).
// Needs AUTH0_MGMT_CLIENT_ID / AUTH0_MGMT_CLIENT_SECRET for an app authorised for the Management API (create:users).
import { readFileSync } from "node:fs";
const domain = process.env.AUTH0_DOMAIN ?? "dev-c2ahg5e8qz7sbd55.jp.auth0.com";
const password = readFileSync(".secrets/test-user-password.txt", "utf8");
const emails = ["cdevargho+driver1@gmail.com", "cdevargho+driver2@gmail.com", "cdevargho+driver3@gmail.com"];
const tr = await fetch(`https://${domain}/oauth/token`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ grant_type: "client_credentials", client_id: process.env.AUTH0_MGMT_CLIENT_ID, client_secret: process.env.AUTH0_MGMT_CLIENT_SECRET, audience: `https://${domain}/api/v2/` }),
});
const tj = await tr.json();
if (!tr.ok) { console.log("token request failed:", tr.status, tj.error, "-", tj.error_description); process.exit(1); }
for (const email of emails) {
  const r = await fetch(`https://${domain}/api/v2/users`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${tj.access_token}` },
    body: JSON.stringify({ connection: "Username-Password-Authentication", email, password, email_verified: true, name: email.split("@")[0] }),
  });
  const j = await r.json().catch(() => ({}));
  console.log(email, "->", r.status, r.ok ? "created" : (j.message ?? j.error ?? "failed"));
}

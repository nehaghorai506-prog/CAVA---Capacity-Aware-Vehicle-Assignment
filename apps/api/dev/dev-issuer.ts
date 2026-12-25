// Local-only token issuer for end-to-end checks. NOT part of any deployment.
// Serves /jwks.json and mints RS256 tokens at /token?email=...&sub=...
// Start the API with AUTH_DEV_JWKS_URL=http://127.0.0.1:4010/jwks.json AUTH_DEV_ISSUER=http://127.0.0.1:4010/
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const PORT = Number(process.env.DEV_ISSUER_PORT ?? 4010);
const ISSUER = `http://127.0.0.1:${PORT}/`;
const AUDIENCE = process.env.AUTH0_AUDIENCE ?? "https://api.cava.local";
const EMAIL = "https://cava.innoventix.app/claims/email";
const VERIFIED = "https://cava.innoventix.app/claims/email_verified";

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "dev-1", alg: "RS256", use: "sig" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", ISSUER);
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (url.pathname === "/jwks.json") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  } else if (url.pathname === "/token") {
    const email = url.searchParams.get("email") ?? "";
    const sub = url.searchParams.get("sub") ?? `dev|${email.split("@")[0]}`;
    const token = await new SignJWT({ [EMAIL]: email, [VERIFIED]: true })
      .setProtectedHeader({ alg: "RS256", kid: "dev-1" })
      .setSubject(sub).setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt().setExpirationTime("8h")
      .sign(privateKey);
    res.setHeader("Content-Type", "text/plain");
    res.end(token);
  } else {
    res.statusCode = 404;
    res.end("not found");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`dev issuer on ${ISSUER} (audience ${AUDIENCE})`));

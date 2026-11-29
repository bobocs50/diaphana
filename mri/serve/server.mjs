// The scan readers as a service of their own: a machine that has them installed lends them to a server that has not (D-046).
//   node mri/serve/server.mjs        listens on 127.0.0.1:8790; mri/serve/setup.sh gives it a public HTTPS address
// It serves the three reader routes of server/routes/mri_read.mjs and nothing else: no app, no partner key, no page.
import { ROOT } from "../../server/lib/env.mjs"; // first: loads .env
import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { send } from "../../server/lib/http.mjs";
import { routes, health } from "../../server/routes/mri_read.mjs";

const digest = (v) => createHash("sha256").update(String(v)).digest();
// Both sides are hashed first, so the comparison takes the same time whatever was sent and however long it is.
export const holdsToken = (req, token) => timingSafeEqual(digest(req.headers.authorization || ""), digest(`Bearer ${token}`));

export function handler(token) {
  return async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    // Open on purpose: it lets anyone check that the address is up, and says only whether a reader is installed.
    if (req.method === "GET" && pathname === "/api/health") return send(res, 200, { ok: true, ...health() });
    // Checked before the body is read: a caller without the token cannot make this machine hold a 150 MB scan.
    if (!holdsToken(req, token)) return send(res, 401, { error: { code: "no_token", message: "This reader needs its token." } });
    const route = routes[`${req.method} ${pathname}`];
    if (!route) return send(res, 404, { error: { code: "not_found", message: "This address only reads scans." } });
    return route(req, res);
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const token = process.env.MRI_READER_TOKEN || "";
  // The address is public, so it never starts open: a short or missing token is a setup mistake, not a mode.
  if (token.length < 32) { console.error("Set MRI_READER_TOKEN (32 characters or more) in .env: mri/serve/setup.sh writes one."); process.exit(1); }
  delete process.env.MRI_REMOTE_URL; // this machine reads the scans itself and must never pass them on
  const PORT = Number(process.env.MRI_READER_PORT || 8790);
  const serve = handler(token);
  // Local only: the tunnel that makes it public connects from this machine.
  http.createServer((req, res) => {
    serve(req, res).catch((e) => {
      console.error(`${req.method} ${String(req.url).split("?")[0]}: ${e.message}`);
      if (!res.headersSent) send(res, 500, { error: { code: "internal", message: "The reader failed." } });
      else res.destroy();
    });
  }).listen(PORT, "127.0.0.1", () => console.log(`Scan readers are lent at http://127.0.0.1:${PORT} from ${ROOT} (${JSON.stringify(health())})`));
}

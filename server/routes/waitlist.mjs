import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ROOT } from "../lib/env.mjs";
import { readJson, send } from "../lib/http.mjs";

const file = process.env.WAITLIST_DB || path.join(ROOT, "data", "waitlist", "signups.sqlite");
let insert;

async function join(req, res) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
    return send(res, 415, { ok: false });
  }
  const body = await readJson(req, 4096).catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
    return send(res, 400, { ok: false });
  }

  if (!insert) {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(file);
    db.exec(`CREATE TABLE IF NOT EXISTS waitlist_signups (
      email TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT`);
    insert = db.prepare("INSERT INTO waitlist_signups (email) VALUES (?) ON CONFLICT (email) DO NOTHING");
  }
  insert.run(email);
  return send(res, 200, { ok: true });
}

export const routes = { "POST /api/waitlist": join };
export const health = () => ({});

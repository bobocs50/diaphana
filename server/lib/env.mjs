// Loads .env from the repository root into process.env. Imported first by server.mjs.
// Keys stay on the server: they are never sent to the browser or logged.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const envFile = path.join(ROOT, ".env");
// KEY="value with spaces" works too; a value is text, never run as code, so quotes are stripped by hand
export function unquote(v) {
  const q = v[0];
  if (v.length < 2 || (q !== '"' && q !== "'") || v.at(-1) !== q) return v;
  const inner = v.slice(1, -1);
  return q === '"' ? inner.replace(/\\n/g, "\n") : inner;
}
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[2] && process.env[m[1]] === undefined) process.env[m[1]] = unquote(m[2]);
  }
}

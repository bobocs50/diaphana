// Loads .env from the repository root into process.env. Imported first by server.mjs.
// Keys stay on the server: they are never sent to the browser or logged.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const envFile = path.join(ROOT, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    // KEY="value with spaces" works too: eval drops the quotes and turns \n escapes into newlines
    if (m && m[2] && process.env[m[1]] === undefined) process.env[m[1]] = /^["'].*["']$/.test(m[2]) ? eval(m[2]) : m[2];
  }
}

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

// A fake key and a fetch that fails, so the Gemini error path runs without any paid call
process.env.GEMINI_API_KEY = "gemini-test"; process.env.GEMINI_MODEL = "gemini-test-model";
const realFetch = globalThis.fetch;
const { routes } = await import("../routes/mri.mjs");

test("a failed Gemini read answers 502 with a fixed message and no stack, cause or internal path (round 19)", async () => {
  const app = http.createServer((req, res) => routes["POST /api/mri"](req, res));
  await new Promise((ok) => app.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${app.address().port}/api/mri`;
  const quiet = console.error;
  globalThis.fetch = async (u, o) => {
    if (String(u).startsWith(url)) return realFetch(u, o);
    throw Object.assign(new Error("connect ECONNREFUSED /Users/someone/secret-path"), { cause: new Error("upstream body with internals") });
  };
  console.error = () => {};
  try {
    const r = await realFetch(url, { method: "POST", body: JSON.stringify({ images: ["data:image/png;base64,AAAA"], report: "" }) });
    const text = await r.text();
    assert.equal(r.status, 502);
    assert.deepEqual(JSON.parse(text), { error: { code: "gemini_error", message: "Gemini could not read the scan." } });
    assert.ok(!/stack|cause|secret-path|internals/.test(text));
  } finally {
    globalThis.fetch = realFetch; console.error = quiet;
    await new Promise((ok) => app.close(ok));
  }
});

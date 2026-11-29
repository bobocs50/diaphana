import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { routes } from "../routes/voice.mjs";
import { routes as liveRoutes } from "../routes/live.mjs";

test("speak without a Gradium key returns the missing-key response", async () => {
  const previous = process.env.GRADIUM_API_KEY;
  delete process.env.GRADIUM_API_KEY;
  const app = http.createServer(routes["POST /api/speak"]);
  await new Promise((resolve) => app.listen(0, resolve));
  try {
    const response = await fetch(`http://localhost:${app.address().port}/api/speak`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Sample speech" }),
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, "no_key");
  } finally {
    await new Promise((resolve) => app.close(resolve));
    if (previous === undefined) delete process.env.GRADIUM_API_KEY;
    else process.env.GRADIUM_API_KEY = previous;
  }
});

test("both transcription routes share a quota independent of read-aloud", async (t) => {
  const previousGradium = process.env.GRADIUM_API_KEY;
  const previousGemini = process.env.GEMINI_API_KEY;
  process.env.GRADIUM_API_KEY = "fixture";
  process.env.GEMINI_API_KEY = "fixture";
  const clientFetch = globalThis.fetch;
  const providerCalls = t.mock.method(globalThis, "fetch", async (url) => {
    if (new URL(url).hostname === "api.gradium.ai") return new Response("fixture");
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"speech":true,"text":"Fixture transcript."}' }] } }] });
  });
  const voiceRoutes = { ...routes, ...liveRoutes };
  const app = http.createServer((req, res) => voiceRoutes[`POST ${req.url}`](req, res));
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${app.address().port}`;
  try {
    const pcm = Buffer.alloc(48_000);
    pcm.fill(Buffer.from([0, 32]), 9_600, 33_600);
    for (const [paths, limit, body] of [
      [["/api/transcribe", "/api/live/transcribe"], 240, pcm],
      [["/api/speak"], 120, JSON.stringify({ text: "Sample speech" })],
    ]) {
      const request = (route) => clientFetch(url + route, { method: "POST", body });
      for (let i = 0; i < limit; i++) {
        const response = await request(paths[i % paths.length]);
        assert.equal(response.status, 200);
        await response.arrayBuffer();
      }
      const calls = providerCalls.mock.callCount();
      for (const route of paths) {
        const response = await request(route);
        assert.equal(response.status, 429);
        assert.equal((await response.json()).error.code, "too_many_voice_requests");
      }
      assert.equal(providerCalls.mock.callCount(), calls);
    }
  } finally {
    await new Promise((resolve) => app.close(resolve));
    if (previousGradium === undefined) delete process.env.GRADIUM_API_KEY;
    else process.env.GRADIUM_API_KEY = previousGradium;
    if (previousGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousGemini;
  }
});

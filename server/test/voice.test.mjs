import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { routes } from "../routes/voice.mjs";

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

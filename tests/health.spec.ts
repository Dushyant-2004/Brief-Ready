import { expect, test } from "@playwright/test";
import { gzipSync } from "node:zlib";

test("health, same-origin access, safe request errors and body limit", async ({ request, baseURL }) => {
  const response = await request.get("/api/health", { headers: { Origin: baseURL! } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", service: "BriefReady" });
  expect(response.headers()["x-powered-by"]).toBeUndefined();
  const external = await request.get("/api/health", { headers: { Origin: "https://other.example" } });
  expect(external.headers()["access-control-allow-origin"]).toBeUndefined();
  expect((await request.get("/unknown")).status()).toBe(404);
  const missing = await request.get("/api/unknown");
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({ error: "Route not found." });

  for (const [body, status, message] of [
    ["{", 400, "Invalid request."],
    ["null", 400, "Invalid request."],
    [JSON.stringify("x".repeat(17000)), 413, "Request too large."],
    ["{}", 404, "Route not found."],
  ] as const) {
    const invalid = await request.post("/api/health", {
      headers: { "Content-Type": "application/json" }, data: body,
    });
    expect(invalid.status()).toBe(status);
    expect(await invalid.json()).toEqual({ error: message });
  }
  const compressed = await request.post("/api/health", {
    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip" },
    data: gzipSync(JSON.stringify({ text: "x".repeat(17000) })),
  });
  expect(compressed.status()).toBe(413);
  expect(await compressed.json()).toEqual({ error: "Request too large." });
});

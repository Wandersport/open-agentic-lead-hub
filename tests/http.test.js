import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const artifacts = [
  "agent-manifest.json", "links.json", "lead_hub.network.json", "agent-mcp.json",
  ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json"
];
let base;
let server;
let closed;

before(async () => {
  server = spawn(process.execPath, [fileURLToPath(new URL("../serve.js", import.meta.url))], {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"]
  });
  closed = once(server, "close");
  const listening = createInterface({ input: server.stdout });
  try {
    const [line] = await Promise.race([
      once(listening, "line", { signal: AbortSignal.timeout(5000) }),
      closed.then(([code]) => { throw Error(`Local server exited before listening: ${code}`); })
    ]);
    const match = /^Local site ready (\d+)$/.exec(line);
    assert.ok(match, line);
    base = `http://127.0.0.1:${match[1]}/`;
  } finally {
    listening.close();
  }
});

after(async () => {
  if (server) {
    server.kill();
    await closed;
  }
});

const corsHeaders = response => [...response.headers].filter(([key]) => key.startsWith("access-control-"));

for (const [label, origin] of [
  ["no Origin header", () => undefined],
  ["same origin", () => new URL(base).origin],
  ["other loopback origin", () => "http://localhost:3000"],
  ["HTTPS origin", () => "https://consumer.example"],
  ["HTTPS origin with a port", () => "https://consumer.example:8443"],
  ["opaque origin", () => "null"]
]) {
  test(`all public discovery artifacts expose credential-free GET and HEAD with ${label}`, async () => {
    const value = origin();
    const headers = value === undefined ? {} : { Origin: value };
    for (const artifact of artifacts) {
      const expected = await readFile(new URL(`../public/${artifact}`, import.meta.url), "utf8");
      for (const method of ["GET", "HEAD"]) {
        const response = await fetch(new URL(artifact, base), { method, headers, redirect: "error", credentials: "omit" });
        const context = `${method} ${artifact}, Origin: ${value}`;
        assert.equal(response.status, 200, context);
        assert.equal(response.headers.get("content-type"), "application/json", context);
        assert.equal(response.headers.get("content-length"), String(Buffer.byteLength(expected)), context);
        assert.deepEqual(corsHeaders(response), [["access-control-allow-origin", "*"]], context);
        assert.equal(response.headers.get("vary"), null, context);
        const body = await response.text();
        if (method === "GET") assert.deepEqual(JSON.parse(body), JSON.parse(expected), context);
        else assert.equal(body, "", context);
      }
    }
  });
}

test("discovery artifacts deny cross-origin preflight and unsupported methods", async () => {
  for (const artifact of artifacts) {
    for (const method of ["OPTIONS", "POST"]) {
      const headers = { Origin: "https://consumer.example" };
      if (method === "OPTIONS") {
        headers["Access-Control-Request-Method"] = "POST";
        headers["Access-Control-Request-Headers"] = "Content-Type";
      }
      const response = await fetch(new URL(artifact, base), { method, headers });
      assert.equal(response.status, 405, `${method} ${artifact}`);
      assert.equal(response.headers.get("allow"), "GET, HEAD");
      assert.deepEqual(corsHeaders(response), []);
      assert.equal(await response.text(), "");
    }
  }
});

test("missing discovery artifacts return 404 without CORS grants", async () => {
  for (const origin of ["https://consumer.example", "null"]) {
    const response = await fetch(new URL(".well-known/missing.json", base), { headers: { Origin: origin } });
    assert.equal(response.status, 404);
    assert.deepEqual(corsHeaders(response), []);
    assert.equal(await response.text(), "Not found");
  }
});

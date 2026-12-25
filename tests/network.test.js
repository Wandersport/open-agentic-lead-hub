import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fetchClosedNetwork } from "../public/discovery.js";

const artifacts = ["agent-manifest.json", "links.json", "lead_hub.network.json"];

for (const [artifact, mode, error] of [
  ["agent-manifest.json", "stalled headers", { name: "TimeoutError" }],
  ["links.json", "stalled body", { name: "TimeoutError" }],
  ["lead_hub.network.json", "invalid JSON", SyntaxError],
  ["lead_hub.network.json", "HTTP failure", /Discovery HTTP 503/]
]) {
  test(`a fresh run recovers after discovery returns ${mode} for ${artifact}`, { timeout: 14000 }, async t => {
    const files = new Map(await Promise.all(artifacts.map(async name =>
      [name, await readFile(new URL(`../public/${name}`, import.meta.url), "utf8")]
    )));
    let failed = false;
    const requests = [];
    const server = createServer((request, response) => {
      const name = request.url.slice(1);
      requests.push(name);
      if (name === artifact && !failed) {
        failed = true;
        if (mode === "stalled headers") return;
        if (mode === "stalled body") {
          response.writeHead(200, { "Content-Type": "application/json" });
          response.write('{"version":');
          return;
        }
        if (mode === "HTTP failure") {
          response.writeHead(503).end();
          return;
        }
        response.end("{");
        return;
      }
      response.end(files.get(name));
    });
    server.listen(0, "127.0.0.1");
    t.after(() => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    }));
    await once(server, "listening");

    const reference = `http://127.0.0.1:${server.address().port}/lead_hub`;
    const realFetch = globalThis.fetch;
    const signals = [];
    t.mock.method(globalThis, "fetch", (url, options) => {
      assert.equal(url.origin, new URL(reference).origin);
      assert.equal(options.cache, "no-store");
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      signals.push(options.signal);
      return realFetch(url, options);
    });

    await assert.rejects(fetchClosedNetwork(reference), error);
    const failedRequests = artifacts.slice(0, artifacts.indexOf(artifact) + 1);
    assert.deepEqual(requests, failedRequests);
    if (mode.startsWith("stalled")) assert.equal(signals.at(-1).aborted, true);

    const { report } = await fetchClosedNetwork(reference);
    assert.deepEqual(requests, [...failedRequests, ...artifacts]);
    assert.equal(new Set(signals).size, signals.length);
    assert.equal(report.peerPolicy, "closed");
    assert.deepEqual(report.agents.flatMap(agent => agent.actions),
      ["discover_profile", "audit_profile", "budget_policy", "simulate_booking"]);
  });
}

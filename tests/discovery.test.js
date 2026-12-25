import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inspectClosedNetwork } from "../public/discovery.js";
import { handshake } from "../public/network.js";

const base = "https://publisher.example/deploy/agents/";
const load = async file => JSON.parse(await readFile(new URL("../public/" + file, import.meta.url), "utf8"));
const bundle = async () => ({
  "agent-manifest.json": await load("agent-manifest.json"),
  "links.json": await load("links.json"),
  "lead_hub.network.json": await load("lead_hub.network.json")
});
function reader(files, requests = []) {
  return async url => {
    requests.push(url.href);
    assert.ok(url.href.startsWith(base));
    const file = url.href.slice(base.length);
    assert.ok(Object.hasOwn(files, file), `Unexpected artifact ${file}`);
    return files[file];
  };
}

test("consumer resolves the exact network beneath a deployment subpath", async () => {
  const files = await bundle();
  const requests = [];
  const { report } = await inspectClosedNetwork(base + "lead_hub", reader(files, requests));
  assert.deepEqual(requests, ["agent-manifest.json", "links.json", "lead_hub.network.json"].map(file => base + file));
  assert.equal(report.frontAgent, "discovery_scout");
  assert.equal(report.peerPolicy, "closed");
  assert.deepEqual(report.agents.map(agent => [agent.name, agent.delegates, agent.actions]), [
    ["discovery_scout", ["redesign_auditor"], ["discover_profile"]],
    ["redesign_auditor", ["budget_guard"], ["audit_profile"]],
    ["budget_guard", ["booking_dispatcher"], ["budget_policy"]],
    ["booking_dispatcher", [], ["simulate_booking"]]
  ]);
});

test("consumer can inspect a different network and honor its declared artifact path", async () => {
  const files = await bundle();
  const graph = files["lead_hub.network.json"];
  const agent = { ...graph.tools[0], name: "guide", tools: [] };
  files["data/guide.json"] = { tools: [agent] };
  files["agent-manifest.json"] = {
    networks: [{ name: "guidebook", front_man: "guide", hocon: base + "data/guide.json" }],
    peer_policy: { mode: "closed" },
    allowed_peers: []
  };
  files["links.json"] = { version: 1, networks: { guidebook: {} } };
  const { report } = await inspectClosedNetwork(base + "guidebook", reader(files));
  assert.deepEqual(report.agents, [{ name: "guide", delegates: [], actions: [] }]);
  assert.equal(report.artifacts.definition, base + "data/guide.json");
});

test("missing and duplicate names stop discovery after the manifest", async () => {
  const files = await bundle();
  const requests = [];
  const read = reader(files, requests);
  await assert.rejects(inspectClosedNetwork(base + "discovery_scout", read), /one exact manifest entry/);
  files["agent-manifest.json"].networks.push(files["agent-manifest.json"].networks[0]);
  await assert.rejects(inspectClosedNetwork(base + "lead_hub", read), /one exact manifest entry/);
  assert.deepEqual(requests, [base + "agent-manifest.json", base + "agent-manifest.json"]);
});

test("out-of-bundle paths and conflicting peer declarations stop before reading the graph", async () => {
  const files = await bundle();
  const manifest = files["agent-manifest.json"];
  const entry = manifest.networks[0];
  const requests = [];
  const read = reader(files, requests);
  for (const hocon of ["https://peer.example/graph.json", "../graph.json", "./%2fgraph.json"]) {
    entry.hocon = hocon;
    await assert.rejects(inspectClosedNetwork(base + "lead_hub", read), /published site directory/);
  }
  entry.hocon = "./lead_hub.network.json";
  manifest.allowed_peers = ["https://peer.example"];
  await assert.rejects(inspectClosedNetwork(base + "lead_hub", read), /empty origin allowlist/);
  manifest.allowed_peers = [];
  files["links.json"].networks.lead_hub = { peer: "https://peer.example/service" };
  await assert.rejects(inspectClosedNetwork(base + "lead_hub", read), /empty version 1 link map/);
  assert.ok(requests.every(url => [base + "agent-manifest.json", base + "links.json"].includes(url)));
});

test("graph validation rejects ambiguous identities and private or remote capabilities", async () => {
  const files = await bundle();
  const original = files["lead_hub.network.json"];
  for (const [mutate, error] of [
    [graph => graph.tools.push({ ...graph.tools[0] }), /Duplicate graph node/],
    [graph => graph.tools[3].tools.push("redesign_auditor"), /delegation cycle/],
    [graph => graph.tools[1].tools.push("https://peer.example/service"), /reference peers or MCP/],
    [graph => graph.tools[1].tools.push({ url: "https://peer.example/mcp" }), /reference peers or MCP/],
    [graph => { graph.link_slots = { peer: {} }; }, /peer links or link slots/],
    [graph => { graph.tools[0].allow.from_downstream = { sly_data: true }; }, /share private context/],
    [graph => { graph.tools[4].toolbox = "external_action"; }, /declared local website action/]
  ]) {
    const graph = structuredClone(original);
    mutate(graph);
    files["lead_hub.network.json"] = graph;
    await assert.rejects(inspectClosedNetwork(base + "lead_hub", reader(files)), error);
  }
  files["lead_hub.network.json"] = original;
  files["agent-manifest.json"].networks[0].front_man = "redesign_auditor";
  await assert.rejects(inspectClosedNetwork(base + "lead_hub", reader(files)), /front agent does not match/);
});

test("simulation dispatch follows the toolbox binding even when the tool node has another name", async () => {
  const files = await bundle();
  const manifest = files["agent-manifest.json"];
  const links = files["links.json"];
  const graph = files["lead_hub.network.json"];
  graph.tools[0].tools[0] = "fixture_reader";
  graph.tools[4].name = "fixture_reader";
  assert.equal(handshake(manifest, links, graph)[0].action, "discover_profile");
  graph.tools[4].toolbox = "website_audit_profile";
  assert.throws(() => handshake(manifest, links, graph), /Incompatible capability order/);
});

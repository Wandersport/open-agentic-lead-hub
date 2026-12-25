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
  for (const hocon of ["https://peer.example/graph.json", "../graph.json", "./%2fgraph.json", "./", "./nested/", "./graph%00.json"]) {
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

const malformedEnvelopes = [
  ["missing closed policy", files => { delete files["agent-manifest.json"].peer_policy; }, /closed peer policy/, 1],
  ["open peer policy", files => { files["agent-manifest.json"].peer_policy.mode = "open"; }, /closed peer policy/, 1],
  ["nonarray allowlist", files => { files["agent-manifest.json"].allowed_peers = {}; }, /origin allowlist/, 1],
  ["malformed deny list", files => { files["agent-manifest.json"].peer_policy.deny_origins = [null]; }, /denied peer origins/, 1],
  ["malformed legacy deny list", files => { files["agent-manifest.json"].peer_policy.denied_origins = "none"; }, /denied peer origins/, 1],
  ["nonobject linking envelope", files => { files["agent-manifest.json"].linking = []; }, /no imports/, 1],
  ["declared peer import", files => { files["agent-manifest.json"].linking.imports = [{ network: "peer" }]; }, /no imports/, 1],
  ["available MCP facade", files => { files["agent-manifest.json"].agent_mcp.available = true; }, /MCP facade/, 1],
  ["coded bundle", files => { files["agent-manifest.json"].coded_tools = { bundle: "./tools.js" }; }, /Coded tool bundles/, 1],
  ["nonobject actions envelope", files => { files["agent-manifest.json"].actions = []; }, /Invalid manifest action list/, 3],
  ["missing network link map", files => { files["links.json"].networks = {}; }, /empty version 1 link map/, 2],
  ["array masquerading as an empty link map", files => { files["links.json"].networks.lead_hub = []; }, /empty version 1 link map/, 2],
  ["string link version", files => { files["links.json"].version = "1"; }, /empty version 1 link map/, 2],
  ["malformed graph references", files => { files["lead_hub.network.json"].tools[0].tools.push(null); }, /nonempty graph tool references/, 3]
];

for (const [label, mutate, error, reads] of malformedEnvelopes) {
  test(`closed discovery rejects ${label}`, async () => {
    const files = await bundle();
    const requests = [];
    mutate(files);
    await assert.rejects(inspectClosedNetwork(base + "lead_hub", reader(files, requests)), error);
    assert.deepEqual(requests, Object.keys(files).slice(0, reads).map(file => base + file));
  });
}

test("simulation dispatch rejects orphan agent nodes outside the four-agent chain", async () => {
  const files = await bundle();
  const manifest = files["agent-manifest.json"];
  const links = files["links.json"];
  const graph = files["lead_hub.network.json"];
  graph.tools.push({ ...graph.tools[3], name: "orphan_agent", tools: [] });
  assert.throws(() => handshake(manifest, links, graph), /Unexpected extra agent nodes/);
});

test("network reference rejects encoded dot segments and null bytes", async () => {
  const files = await bundle();
  const requests = [];
  for (const bad of ["%2e", "%2e%2e", "lead%00hub"]) {
    await assert.rejects(inspectClosedNetwork(base + bad, reader(files, requests)), /end in a network name/);
  }
  assert.deepEqual(requests, []);
});

test("closed discovery validates agent shape after graph replacements", async () => {
  const files = await bundle();
  const graph = files["lead_hub.network.json"];
  graph.commondefs = { replacement_values: { "{references}": null } };
  graph.tools[0].tools = ["{references}"];
  await assert.rejects(inspectClosedNetwork(base + "lead_hub", reader(files)), /nonempty graph tool references/);
});

function seededPicker(seed) {
  return items => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return items[Math.floor(seed / 2 ** 32 * items.length)];
  };
}

for (const [label, seed, artifact, mutate, error, reads] of [
  ["peer imports", 7401, "agent-manifest.json", (value, malformed) => { value.linking.imports = malformed; }, /no imports/, 1],
  ["link maps", 7402, "links.json", (value, malformed) => { value.networks.lead_hub = malformed; }, /empty version 1 link map/, 2],
  ["tool names", 7403, "lead_hub.network.json", (value, malformed) => { value.tools[0].name = malformed; }, /named tool definitions/, 3]
]) {
  test(`seeded malformed ${label} reject consistently`, async () => {
    const original = await bundle();
    const pick = seededPicker(seed);
    const variants = [null, false, 0, " ", ["local"], { value: false }];
    const observed = new Set();
    for (let index = 0; index < 48; index++) {
      const malformed = pick(variants);
      observed.add(malformed);
      const files = structuredClone(original);
      const requests = [];
      mutate(files[artifact], malformed);
      await assert.rejects(inspectClosedNetwork(base + "lead_hub", reader(files, requests)), error,
        `seed ${seed}, sample ${index}, data ${JSON.stringify(malformed)}`);
      assert.deepEqual(requests, Object.keys(files).slice(0, reads).map(file => base + file));
    }
    assert.equal(observed.size, variants.length);
  });
}

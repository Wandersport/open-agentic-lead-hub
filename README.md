# Lead Atelier

Open Agentic Web Challenge project using the Worldwide Agentic Web MVP Profile 0.3. A browser-local workflow converts synthetic or supplied public-business snapshots into redesign evidence and a bilingual booking handoff.

Target deployment: https://wandersport.github.io/ws100-tools/open-agentic-web/

## Run locally

Requires Node.js 22 or 24, and a modern browser with WebCrypto and IndexedDB.

```sh
npm test
npm run serve
```

Open http://127.0.0.1:8787/. Select a synthetic fixture or edit the snapshot JSON. Run Agent Network executes the published graph with deterministic browser-local stage handlers and no model inference costs. Each run authorizes a local simulation. There is no outbound scanning, booking delivery, payment or outreach.

In a fresh browser origin, use Run Agent Network, Replay duplicate, Simulate outage, Recover outage, and Test daily cap in that order. The first run reserves one slot, replay returns the same receipt, outage reserves the second slot with a dead-letter record, recovery changes that record to human handoff, and a third unique request is rejected. Reload between outage and recovery to see durable recovery. Download the complete receipt as JSON or a standalone, printable HTML audit with localized evidence, triage, budget decision, recovery guidance and execution trace. The topology shows actual capability callbacks, including blocked stages after a failure, and respects reduced-motion preferences.

## Network and interoperability

The public site root has an agent manifest, peer link map and fully resolved Neuro SAN JSON graph. The exact network name is `lead_hub`. The discovery loader retrieves the live manifest, link map and network using relative same-site fetches with credentials omitted, validates the graph using the official kernel, verifies the front agent, registered capabilities, supported schemas, and bounded chain order, then executes the four stages and produces a message trace. The closed peer policy permits no external origins. The optional nsDeploy discovery files mirror the manifest linking and unavailable MCP metadata. The linking export includes both lead_hub and discovery_scout aliases. The five fictional fixtures preserve the original three examples and add a UK physiotherapy clinic with an email-based appointment handler and unclear booking CTA, plus a Spanish workshop with a JavaScript reservation action and mobile layout gaps.

- Discovery Scout validates a supplied profile and normalizes its HTTPS URL. No DNS, HTML scans or remote calls.
- Redesign Auditor classifies form action evidence as WORKING_HANDLER, UNKNOWN_JS or BROKEN. WORKING_HANDLER denotes plausible static evidence, never verified delivery. Unsupported or unsafe destinations fail closed.
- Budget Guard enforces two synthetic slots per UTC day for a fixed synthetic tenant represented by a SHA-256 WebCrypto digest. IndexedDB serializes the reservation and receipt in one transaction. Duplicate triggers do not consume additional slots. The cap persists across reloads and tabs.
- Booking Dispatcher stores an EN or ES internal draft, a human handoff, or an outage dead letter. Recovery reuses the original reservation and payload. The trigger key binds tenant, normalized URL and trigger. A changed payload for the same key is rejected. No delivery operation exists.

An optional chat uses the official unmodified browser runtime and its supported AI model settings. Users can supply a router, model and provider key if they choose. Model calls are user initiated and can incur provider charges. The site has no funded provider or embedded credential. The default router is Otari and a key is required. The runtime keeps BYOK profiles in origin-scoped storage, with deletion through model settings. Chat tools read the fixture catalog, audit supplied fields, read budget policy and request a simulation. The write action is marked irreversible, triggering the runtime's review dialog with exact arguments. No private-context fields pass through agent delegation.

## Verification

Inspect the saved public artifacts from a consumer's perspective. Pass the exact network URL and the directory corresponding to its site base:

```sh
node verify-discovery.js https://wandersport.github.io/ws100-tools/open-agentic-web/lead_hub public
```

The verifier prints the resolved artifact URLs, front agent, delegation edges, declared action bindings and closed peer policy as JSON. It exits with status 1 when the artifacts disagree. You can point it at another saved, closed JSON bundle or reuse `inspectClosedNetwork(reference, readJson)` from `public/discovery.js` with your own artifact reader. The demo uses the same inspector before running its local stages.

The scan covers exact-name resolution and the declared artifact location from MVP Profile 0.3 sections 3.2 and 3.3, graph checks from sections 2.1 and 3.1, and the closed bundle's private-context rules from section 5. It reads local files only. Its supported profile uses fully resolved JSON, same-directory or nested artifact paths, and no peer links, MCP, or coded tools. Live hosting, CORS, consent, action execution and model inference require separate verification.

Run the challenge's official checker against the local server with the unpacked challenge source:

```sh
node "$AGENTIC_WEB_ROOT/conformance/check_site.mjs" http://127.0.0.1:8787/ --scripted-only --local-site
```

Set `AGENTIC_WEB_ROOT` to the unpacked [challenge repository](https://github.com/cognizant-ai-labs/agentic-web). For browser integration, install Chrome and run these commands while the server is running:

```sh
npm ci
node tests/browser.mjs
```

The official scripted Stage 1 conformance check passed locally and on public GitHub Pages, including model stand-in calls, grounded tool results, approval and key routing. No real provider inference was used. The repository includes five screenshots, a silent demonstration video and CI checks. The local server supplies wildcard CORS for public artifacts. The deployment uses a closed peer policy.

## Licensing and provenance

Original project code and UI are MIT licensed (LICENSE). The vendored `public/runtime/` is the challenge's official agentify-website runtime, copied from the supplied upstream snapshot without modification. Its own README documents nsdeploy commit 53a787c (2026-11-11) and the official agentify-website patches. Apache 2.0 licensing is retained in runtime/LICENSE.txt and UPSTREAM-LICENSE.txt. The upstream implementation is available at https://github.com/cognizant-ai-labs/agentic-web and https://github.com/cognizant-ai-lab/nsdeploy.

import test from "node:test";
import assert from "node:assert/strict";
import { briefHtml } from "../public/domain.js";

function resultWithText(text, language) {
  return {
    network: text,
    profile: { name: text, url: text, formAction: text, language },
    audit: { status: text, score: text },
    decision: text,
    count: text,
    cap: text,
    receipt: Object.fromEntries(
      ["id", "status", "attempt", "day", "createdAt", "trigger", "tenantHash", "message", "handoff"]
        .map(field => [field, text])
    ),
    trace: [{ from: text, to: text, message: text }]
  };
}

for (const [label, supplied, encoded] of [
  ["quotes and ampersands", `O'Neil & "Partners"`, "O&#39;Neil &amp; &quot;Partners&quot;"],
  ["angle brackets", "<form>Notes</form>", "&lt;form&gt;Notes&lt;/form&gt;"],
  ["entity-looking text", "&lt;notes&gt; &#x26; &amp;", "&amp;lt;notes&amp;gt; &amp;#x26; &amp;amp;"],
  ["closing tags", "</title></style></li>", "&lt;/title&gt;&lt;/style&gt;&lt;/li&gt;"],
  ["multilingual characters", "Málaga & 東京 ✨", "Málaga &amp; 東京 ✨"],
  ["mixed line endings", "first\r\nsecond\rthird", "first&#13;\nsecond&#13;third"]
]) {
  test(`HTML brief preserves ${label} in text across all export fields`, () => {
    const marker = "export-text-marker";
    for (const language of ["EN", "ES"]) {
      const baseline = briefHtml(resultWithText(marker, language));
      assert.equal(baseline.split(marker).length - 1, 21);
      assert.equal(briefHtml(resultWithText(supplied, language)), baseline.replaceAll(marker, () => encoded));
    }
  });
}

test("HTML brief keeps URLs as plain text and blocks active content by policy", () => {
  const url = "https://business.example/request?a=1&b=2";
  const html = briefHtml(resultWithText(url, "EN"));
  assert.match(html, /<dd>https:\/\/business\.example\/request\?a=1&amp;b=2<\/dd>/);
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">/);
  assert.doesNotMatch(html, /<(?:a|script|form|iframe|img|link)\b|\s(?:src|href|action)=/i);
});

test("unknown decision and receipt status stay literal without inherited notes", () => {
  for (const text of ["constructor", "__proto__", "toString"]) {
    const html = briefHtml(resultWithText(text, "EN"));
    assert.match(html, new RegExp(`<dt>Decision</dt><dd>${text}</dd>`));
    assert.match(html, new RegExp(`<dt>Status</dt><dd>${text}</dd>`));
    assert.doesNotMatch(html, /\[native code\]|\[object Object\]/);
  }
});

function receiptResult(language, decision, receiptOverrides = {}) {
  return {
    network: "lead_hub",
    profile: { name: "Fixture", url: "https://fixture.demo.invalid/", language, mobile: true, clearCTA: true, formAction: "/book", networkRequests: 0 },
    audit: { status: "WORKING_HANDLER", score: 0 },
    decision,
    count: 1,
    cap: 2,
    receipt: {
      id: "r-1",
      status: "HUMAN_HANDOFF",
      attempt: 2,
      day: "2026-12-27",
      createdAt: "2026-12-27T23:50:24.352Z",
      updatedAt: "2026-12-27T23:50:24.902Z",
      trigger: "t-1",
      tenantHash: "h-1",
      message: "Draft",
      handoff: "Human approval",
      ...receiptOverrides
    },
    trace: []
  };
}

test("HTML brief includes localized updated timestamp after recovery and replay while retaining created time", () => {
  const createdAt = "2026-12-27T23:50:24.352Z";
  const updatedAt = "2026-12-27T23:50:24.902Z";
  for (const decision of ["RETRY", "REPLAY"]) {
    for (const [language, createdLabel, updatedLabel] of [["EN", "Created", "Updated"], ["ES", "Creación", "Actualización"]]) {
      const html = briefHtml(receiptResult(language, decision, { createdAt, updatedAt }));
      const createdPair = `<dt>${createdLabel}</dt><dd>${createdAt}</dd>`;
      const updatedPair = `<dt>${updatedLabel}</dt><dd>${updatedAt}</dd>`;
      assert.ok(html.includes(createdPair), `${language} ${decision} missing created`);
      assert.ok(html.includes(updatedPair), `${language} ${decision} missing updated`);
      assert.ok(html.indexOf(createdPair) < html.indexOf(updatedPair));
    }
  }
});

test("HTML brief keeps updated timestamp for same-millisecond recovery and omits duplicate on attempt 1", () => {
  const same = "2026-12-27T23:50:24.352Z";
  for (const decision of ["RETRY", "REPLAY"]) {
    const htmlEn = briefHtml(receiptResult("EN", decision, { attempt: 2, createdAt: same, updatedAt: same }));
    assert.ok(htmlEn.includes(`<dt>Created</dt><dd>${same}</dd><dt>Updated</dt><dd>${same}</dd>`));
    const htmlEs = briefHtml(receiptResult("ES", decision, { attempt: 2, createdAt: same, updatedAt: same }));
    assert.ok(htmlEs.includes(`<dt>Creación</dt><dd>${same}</dd><dt>Actualización</dt><dd>${same}</dd>`));
  }
  for (const status of ["DEAD_LETTER", "HUMAN_HANDOFF"]) {
    const htmlEn = briefHtml(receiptResult("EN", "RESERVED", { status, attempt: 1, createdAt: same, updatedAt: same }));
    assert.ok(htmlEn.includes(`<dt>Created</dt><dd>${same}</dd>`));
    assert.ok(!htmlEn.includes("<dt>Updated</dt>"));
    const htmlEs = briefHtml(receiptResult("ES", "RESERVED", { status, attempt: 1, createdAt: same, updatedAt: same }));
    assert.ok(htmlEs.includes(`<dt>Creación</dt><dd>${same}</dd>`));
    assert.ok(!htmlEs.includes("<dt>Actualización</dt>"));
  }
});

test("HTML brief shows updated timestamp without mislabeling DEAD_LETTER attempt 1 when updatedAt differs", () => {
  const createdAt = "2026-12-27T23:50:24.352Z";
  const updatedAt = "2026-12-27T23:55:00.000Z";
  const htmlEn = briefHtml(receiptResult("EN", "REPLAY", { status: "DEAD_LETTER", attempt: 1, createdAt, updatedAt }));
  assert.ok(htmlEn.includes(`<dt>Created</dt><dd>${createdAt}</dd><dt>Updated</dt><dd>${updatedAt}</dd>`));
  assert.ok(!htmlEn.includes("<dt>Recovered</dt>"));
  const htmlEs = briefHtml(receiptResult("ES", "REPLAY", { status: "DEAD_LETTER", attempt: 1, createdAt, updatedAt }));
  assert.ok(htmlEs.includes(`<dt>Creación</dt><dd>${createdAt}</dd><dt>Actualización</dt><dd>${updatedAt}</dd>`));
  assert.ok(!htmlEs.includes("<dt>Recuperación</dt>"));
});

test("HTML brief preserves backward compatibility for missing, blank, or non-string updatedAt and missing createdAt", () => {
  const createdAt = "2026-12-27T23:50:24.352Z";
  for (const updatedAt of [undefined, null, "", "   ", 12345, false]) {
    for (const [language, createdLabel, updatedLabel] of [["EN", "Created", "Updated"], ["ES", "Creación", "Actualización"]]) {
      const html = briefHtml(receiptResult(language, "RETRY", { attempt: 2, createdAt, updatedAt }));
      assert.ok(html.includes(`<dt>${createdLabel}</dt><dd>${createdAt}</dd>`));
      assert.ok(!html.includes(`<dt>${updatedLabel}</dt>`));
    }
  }
  const updatedOnly = "2026-12-27T23:50:24.902Z";
  const missingCreatedEn = briefHtml(receiptResult("EN", "RETRY", { createdAt: undefined, updatedAt: updatedOnly }));
  assert.ok(missingCreatedEn.includes(`<dt>Created</dt><dd>Not available</dd><dt>Updated</dt><dd>${updatedOnly}</dd>`));
  const missingCreatedEs = briefHtml(receiptResult("ES", "RETRY", { createdAt: undefined, updatedAt: updatedOnly }));
  assert.ok(missingCreatedEs.includes(`<dt>Creación</dt><dd>Sin datos</dd><dt>Actualización</dt><dd>${updatedOnly}</dd>`));
  const noReceipt = briefHtml({ ...receiptResult("ES", "CAP_REJECTED"), receipt: null });
  assert.ok(noReceipt.includes("No se devolvió un recibo."));
  assert.ok(!noReceipt.includes("<dt>Actualización</dt>"));
});

test("HTML brief escapes updatedAt text across special characters in EN and ES", () => {
  for (const [supplied, encoded] of [
    [`O'Neil & "Partners"`, "O&#39;Neil &amp; &quot;Partners&quot;"],
    ["<form>Notes</form>", "&lt;form&gt;Notes&lt;/form&gt;"],
    ["</title></style></li>", "&lt;/title&gt;&lt;/style&gt;&lt;/li&gt;"],
    ["first\r\nsecond\rthird", "first&#13;\nsecond&#13;third"]
  ]) {
    for (const [language, updatedLabel] of [["EN", "Updated"], ["ES", "Actualización"]]) {
      const html = briefHtml(receiptResult(language, "RETRY", { updatedAt: supplied }));
      assert.ok(html.includes(`<dt>${updatedLabel}</dt><dd>${encoded}</dd>`));
    }
  }
});

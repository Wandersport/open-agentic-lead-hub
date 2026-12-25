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

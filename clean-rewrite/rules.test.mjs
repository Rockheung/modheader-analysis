import { buildAllRules, buildHeaderRules, buildRedirectRules } from "./rules.js";
import assert from "node:assert";

// request + response header, set/append/remove ops
let r = buildHeaderRules({
  headers: [
    { name: "X-A", value: "1", enabled: true },
    { name: "X-App", value: "2", enabled: true, op: "append" },
    { name: "Referer", enabled: true, op: "remove" },
    { name: "X-Off", value: "9", enabled: false }
  ],
  respHeaders: [{ name: "X-Resp", value: "y", enabled: true }]
}, 5);
assert.equal(r.length, 1);
assert.deepEqual(r[0].action.requestHeaders, [
  { header: "X-A", operation: "set", value: "1" },
  { header: "X-App", operation: "append", value: "2" },
  { header: "Referer", operation: "remove" }
]);
assert.deepEqual(r[0].action.responseHeaders, [{ header: "X-Resp", operation: "set", value: "y" }]);
assert.equal(r[0].condition.urlFilter, "*");
assert.ok(r[0].condition.resourceTypes.includes("xmlhttprequest"), "AJAX/xhr must be covered");

// multiple URL filters -> one rule per filter (OR semantics)
r = buildHeaderRules({
  headers: [{ name: "A", value: "b", enabled: true }],
  urlFilters: [{ urlRegex: "^https://x/", enabled: true }, { urlRegex: "^https://y/", enabled: true }, { urlRegex: "^https://z/", enabled: false }]
}, 1);
assert.equal(r.length, 2, "two enabled filters -> two rules");
assert.equal(r[0].condition.regexFilter, "^https://x/");
assert.equal(r[1].condition.regexFilter, "^https://y/");
assert.equal(r[0].condition.urlFilter, undefined);

// no headers => no rule
assert.equal(buildHeaderRules({ headers: [] }, 1).length, 0);

// redirects
r = buildRedirectRules({ redirects: [{ from: "a(.*)", to: "b\\1", enabled: true }, { from: "x", to: "y", enabled: false }] }, 10);
assert.equal(r.length, 1);
assert.equal(r[0].action.type, "redirect");
assert.equal(r[0].action.redirect.regexSubstitution, "b\\1");

// buildAllRules: unique ids, skips disabled profiles, multi-filter multiplies
const all = buildAllRules([
  { enabled: true, headers: [{ name: "A", value: "1", enabled: true }],
    urlFilters: [{ urlRegex: "^https://a/", enabled: true }, { urlRegex: "^https://b/", enabled: true }],
    redirects: [{ from: "p", to: "q", enabled: true }] },
  { enabled: false, headers: [{ name: "Z", value: "9", enabled: true }] },
  { enabled: true, respHeaders: [{ name: "R", value: "2", enabled: true }] }
]);
const ids = all.map((x) => x.id);
assert.equal(new Set(ids).size, ids.length, "ids must be unique");
assert.equal(all.length, 4, "2 header rules (2 filters) + 1 redirect + 1 resp rule");

// paused => no rules
assert.equal(buildAllRules([{ enabled: true, headers: [{ name: "A", value: "1", enabled: true }] }], true).length, 0);

console.log("All rules tests passed:", all.length, "rules built, ids:", ids.join(","));

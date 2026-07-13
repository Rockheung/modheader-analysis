import { buildAllRules, buildHeaderRules, buildRedirectRules } from "./rules.js";
import assert from "node:assert";

// request + response header set
let r = buildHeaderRules({
  headers: [{ name: "X-A", value: "1", enabled: true }, { name: "X-Off", value: "2", enabled: false }],
  removeHeaders: [{ name: "Referer", enabled: true }],
  respHeaders: [{ name: "X-Resp", value: "y", enabled: true }]
}, 5);
assert.equal(r.length, 1);
assert.equal(r[0].id, 5);
assert.deepEqual(r[0].action.requestHeaders, [
  { header: "X-A", operation: "set", value: "1" },
  { header: "Referer", operation: "remove" }
]);
assert.deepEqual(r[0].action.responseHeaders, [{ header: "X-Resp", operation: "set", value: "y" }]);
assert.equal(r[0].condition.urlFilter, "*");

// urlRegex becomes regexFilter
r = buildHeaderRules({ headers: [{ name: "A", value: "b", enabled: true }], urlRegex: "^https://x/" }, 1);
assert.equal(r[0].condition.regexFilter, "^https://x/");
assert.equal(r[0].condition.urlFilter, undefined);

// no headers => no rule
assert.equal(buildHeaderRules({ headers: [] }, 1).length, 0);

// redirects
r = buildRedirectRules({ redirects: [{ from: "a(.*)", to: "b\\1", enabled: true }, { from: "x", to: "y", enabled: false }] }, 10);
assert.equal(r.length, 1);
assert.equal(r[0].action.type, "redirect");
assert.equal(r[0].action.redirect.regexSubstitution, "b\\1");

// buildAllRules: unique ids, skips disabled profiles
const all = buildAllRules([
  { enabled: true, headers: [{ name: "A", value: "1", enabled: true }], redirects: [{ from: "p", to: "q", enabled: true }] },
  { enabled: false, headers: [{ name: "Z", value: "9", enabled: true }] },
  { enabled: true, respHeaders: [{ name: "R", value: "2", enabled: true }] }
]);
const ids = all.map((x) => x.id);
assert.equal(new Set(ids).size, ids.length, "ids must be unique");
assert.equal(all.length, 3);

console.log("All rules tests passed:", all.length, "rules built, ids:", ids.join(","));

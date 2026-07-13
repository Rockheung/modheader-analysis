// Pure functions: turn user profiles into declarativeNetRequest dynamic rules.
// No network calls, no storage side effects — easy to unit test.

const ALL_RESOURCE_TYPES = [
  "main_frame", "sub_frame", "stylesheet", "script", "image", "font",
  "object", "xmlhttprequest", "ping", "csp_report", "media", "websocket", "other"
];

// A profile is:
// { id, title, color, enabled,
//   headers:     [{name, value, enabled, op?}],  // request headers  (op: set|append|remove)
//   respHeaders: [{name, value, enabled, op?}],  // response headers (op: set|append|remove)
//   redirects:   [{from, to, enabled}],           // regexFilter -> regexSubstitution
//   urlFilters:  [{urlRegex, enabled}],           // include filters (OR); empty = all urls
//   resourceTypes: string[] }                     // optional subset of ALL_RESOURCE_TYPES

function enabledHeaders(list) {
  return (list || []).filter((x) => x && x.enabled !== false && x.name);
}

function headerOp(h) {
  const op = h.op || "set";
  if (op === "remove") return { header: h.name, operation: "remove" };
  return { header: h.name, operation: op, value: String(h.value ?? "") };
}

function resourceTypesOf(profile) {
  return profile.resourceTypes && profile.resourceTypes.length
    ? profile.resourceTypes
    : ALL_RESOURCE_TYPES;
}

// One condition per enabled URL filter (OR semantics); fallback to match-all.
function conditionsOf(profile) {
  const rts = resourceTypesOf(profile);
  const filters = (profile.urlFilters || []).filter(
    (f) => f && f.enabled !== false && f.urlRegex && f.urlRegex.trim()
  );
  if (!filters.length) return [{ urlFilter: "*", resourceTypes: rts }];
  return filters.map((f) => ({ regexFilter: f.urlRegex.trim(), resourceTypes: rts }));
}

// Build modifyHeaders rules (request + response) for one profile.
export function buildHeaderRules(profile, startId) {
  const requestHeaders = enabledHeaders(profile.headers).map(headerOp);
  const responseHeaders = enabledHeaders(profile.respHeaders).map(headerOp);
  if (!requestHeaders.length && !responseHeaders.length) return [];

  const action = { type: "modifyHeaders" };
  if (requestHeaders.length) action.requestHeaders = requestHeaders;
  if (responseHeaders.length) action.responseHeaders = responseHeaders;

  let id = startId;
  return conditionsOf(profile).map((condition) => ({
    id: id++, priority: 1, action: structuredClone(action), condition
  }));
}

// Build redirect rules for one profile. Each redirect carries its own regex.
export function buildRedirectRules(profile, startId) {
  const redirects = (profile.redirects || []).filter(
    (r) => r && r.enabled !== false && r.from && r.to
  );
  const rts = resourceTypesOf(profile);
  return redirects.map((r, i) => ({
    id: startId + i,
    priority: 1,
    action: { type: "redirect", redirect: { regexSubstitution: r.to } },
    condition: { regexFilter: r.from, resourceTypes: rts }
  }));
}

// Turn all enabled profiles into a flat, id-unique dynamic-rule set.
// When `paused` is true, no rules are produced.
export function buildAllRules(profiles, paused) {
  if (paused) return [];
  const rules = [];
  let nextId = 1;
  for (const p of profiles || []) {
    if (!p || p.enabled === false) continue;
    for (const rule of buildHeaderRules(p, nextId)) { rule.id = nextId++; rules.push(rule); }
    for (const rule of buildRedirectRules(p, nextId)) { rule.id = nextId++; rules.push(rule); }
  }
  return rules;
}

export { ALL_RESOURCE_TYPES };

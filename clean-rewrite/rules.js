// Pure functions: turn user profiles into declarativeNetRequest dynamic rules.
// No network calls, no storage side effects — easy to unit test.

const ALL_RESOURCE_TYPES = [
  "main_frame", "sub_frame", "stylesheet", "script", "image", "font",
  "object", "xmlhttprequest", "ping", "csp_report", "media", "websocket", "other"
];

// A profile is:
// { id, title, enabled,
//   headers:      [{name, value, enabled}],   // request headers, operation "set"
//   removeHeaders:[{name, enabled}],           // request headers to strip
//   respHeaders:  [{name, value, enabled}],   // response headers, operation "set"
//   redirects:    [{from, to, enabled}],       // regexFilter -> regexSubstitution
//   urlRegex:     string,                       // optional: only apply when URL matches
//   resourceTypes:string[] }                    // optional subset of ALL_RESOURCE_TYPES

function enabledOnly(list) {
  return (list || []).filter((x) => x && x.enabled !== false && x.name);
}

function baseCondition(profile) {
  const cond = {
    resourceTypes: profile.resourceTypes && profile.resourceTypes.length
      ? profile.resourceTypes
      : ALL_RESOURCE_TYPES
  };
  if (profile.urlRegex && profile.urlRegex.trim()) {
    cond.regexFilter = profile.urlRegex.trim();
  } else {
    cond.urlFilter = "*";
  }
  return cond;
}

// Build modifyHeaders rules (request + response) for one profile.
export function buildHeaderRules(profile, startId) {
  const requestHeaders = [
    ...enabledOnly(profile.headers).map((h) => ({
      header: h.name, operation: "set", value: String(h.value ?? "")
    })),
    ...enabledOnly(profile.removeHeaders).map((h) => ({
      header: h.name, operation: "remove"
    }))
  ];
  const responseHeaders = enabledOnly(profile.respHeaders).map((h) => ({
    header: h.name, operation: "set", value: String(h.value ?? "")
  }));

  if (!requestHeaders.length && !responseHeaders.length) return [];

  const action = { type: "modifyHeaders" };
  if (requestHeaders.length) action.requestHeaders = requestHeaders;
  if (responseHeaders.length) action.responseHeaders = responseHeaders;

  return [{
    id: startId,
    priority: 1,
    action,
    condition: baseCondition(profile)
  }];
}

// Build redirect rules for one profile.
export function buildRedirectRules(profile, startId) {
  const redirects = (profile.redirects || []).filter(
    (r) => r && r.enabled !== false && r.from && r.to
  );
  return redirects.map((r, i) => ({
    id: startId + i,
    priority: 1,
    action: { type: "redirect", redirect: { regexSubstitution: r.to } },
    condition: {
      regexFilter: r.from,
      resourceTypes: profile.resourceTypes && profile.resourceTypes.length
        ? profile.resourceTypes
        : ALL_RESOURCE_TYPES
    }
  }));
}

// Turn all enabled profiles into a flat, id-unique dynamic-rule set.
export function buildAllRules(profiles) {
  const rules = [];
  let nextId = 1;
  for (const p of profiles || []) {
    if (!p || p.enabled === false) continue;
    const hr = buildHeaderRules(p, nextId);
    for (const rule of hr) { rule.id = nextId++; rules.push(rule); }
    const rr = buildRedirectRules(p, nextId);
    for (const rule of rr) { rule.id = nextId++; rules.push(rule); }
  }
  return rules;
}

export { ALL_RESOURCE_TYPES };

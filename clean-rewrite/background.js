import { buildAllRules } from "./rules.js";

const PROFILES_KEY = "profiles";
const PAUSED_KEY = "paused";

async function loadState() {
  const data = await chrome.storage.local.get([PROFILES_KEY, PAUSED_KEY]);
  return { profiles: data[PROFILES_KEY] || [], paused: !!data[PAUSED_KEY] };
}

// Replace the entire dynamic ruleset with rules derived from current state.
async function syncRules() {
  const { profiles, paused } = await loadState();
  const desired = buildAllRules(profiles, paused);

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: desired
  });

  await chrome.action.setBadgeText({ text: paused ? "❚❚" : (desired.length ? String(desired.length) : "") });
  await chrome.action.setBadgeBackgroundColor({ color: paused ? "#9e9e9e" : "#4a9ee8" });
}

chrome.runtime.onInstalled.addListener(syncRules);
chrome.runtime.onStartup.addListener(syncRules);

// Re-sync whenever the popup edits stored state.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes[PROFILES_KEY] || changes[PAUSED_KEY])) syncRules();
});

// Allow the popup to force a sync.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "sync") {
    syncRules().then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true; // async response
  }
});

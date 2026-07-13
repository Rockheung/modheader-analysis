import { buildAllRules } from "./rules.js";

const STORAGE_KEY = "profiles";

async function loadProfiles() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return data[STORAGE_KEY] || [];
}

// Replace the entire dynamic ruleset with rules derived from current profiles.
async function syncRules() {
  const profiles = await loadProfiles();
  const desired = buildAllRules(profiles);

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules: desired
  });

  const active = desired.length;
  await chrome.action.setBadgeText({ text: active ? String(active) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#1565c0" });
}

chrome.runtime.onInstalled.addListener(syncRules);
chrome.runtime.onStartup.addListener(syncRules);

// Re-sync whenever the popup edits stored profiles.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEY]) syncRules();
});

// Allow the popup to force a sync / read errors.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "sync") {
    syncRules().then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true; // async response
  }
});

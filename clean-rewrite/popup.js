// Single-profile editor. Persists to chrome.storage.local; the service worker
// watches storage and rebuilds declarativeNetRequest rules. No network access.

const STORAGE_KEY = "profiles";

const state = {
  enabled: true,
  headers: [],       // {name, value, enabled}
  respHeaders: [],
  urlRegex: ""
};

function makeRow(list, item, listName) {
  const row = document.createElement("div");
  row.className = "row";

  const name = document.createElement("input");
  name.type = "text"; name.placeholder = "Name"; name.value = item.name || "";
  name.oninput = () => { item.name = name.value; };

  const value = document.createElement("input");
  value.type = "text"; value.placeholder = "Value"; value.value = item.value || "";
  value.oninput = () => { item.value = value.value; };

  const on = document.createElement("input");
  on.type = "checkbox"; on.checked = item.enabled !== false;
  on.title = "Enabled";
  on.onchange = () => { item.enabled = on.checked; };

  const del = document.createElement("button");
  del.className = "del"; del.textContent = "✕"; del.title = "Remove";
  del.onclick = () => {
    const i = list.indexOf(item);
    if (i >= 0) list.splice(i, 1);
    render();
  };

  row.append(name, value, on, del);
  return row;
}

function render() {
  document.getElementById("enabled").checked = state.enabled;
  document.getElementById("urlRegex").value = state.urlRegex;

  const req = document.getElementById("reqHeaders");
  req.replaceChildren(...state.headers.map((h) => makeRow(state.headers, h, "headers")));

  const resp = document.getElementById("respHeaders");
  resp.replaceChildren(...state.respHeaders.map((h) => makeRow(state.respHeaders, h, "respHeaders")));
}

async function load() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const profile = (data[STORAGE_KEY] || [])[0];
  if (profile) {
    state.enabled = profile.enabled !== false;
    state.headers = profile.headers || [];
    state.respHeaders = profile.respHeaders || [];
    state.urlRegex = profile.urlRegex || "";
  }
  render();
}

async function save() {
  state.urlRegex = document.getElementById("urlRegex").value;
  const profile = {
    id: "default",
    title: "Default",
    enabled: state.enabled,
    headers: state.headers.filter((h) => h.name),
    respHeaders: state.respHeaders.filter((h) => h.name),
    urlRegex: state.urlRegex
  };
  await chrome.storage.local.set({ [STORAGE_KEY]: [profile] });
  const status = document.getElementById("status");
  status.textContent = "Saved";
  setTimeout(() => { status.textContent = ""; }, 1200);
}

document.getElementById("enabled").onchange = (e) => { state.enabled = e.target.checked; };
document.getElementById("save").onclick = save;
document.querySelectorAll(".add").forEach((btn) => {
  btn.onclick = () => {
    const listName = btn.dataset.list;
    state[listName].push({ name: "", value: "", enabled: true });
    render();
  };
});

load();

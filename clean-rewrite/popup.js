// ModHeader-style multi-profile header editor. Persists to chrome.storage.local;
// the service worker watches storage and rebuilds declarativeNetRequest rules.
// No network access, no accounts, no telemetry.

const COLORS = ["#4a9ee8", "#ff6d00", "#43a047", "#e53935", "#8e24aa", "#00897b", "#fbc02d", "#6d4c41"];

// Section descriptors: which profile list they edit and the columns per row.
const SECTIONS = [
  { key: "headers",     label: "Request headers",  cols: [{ f: "name", ph: "Name" }, { f: "value", ph: "Value" }] },
  { key: "respHeaders", label: "Response headers", cols: [{ f: "name", ph: "Name" }, { f: "value", ph: "Value" }] },
  { key: "urlFilters",  label: "Filters (URL regex — leave empty to match all)", cols: [{ f: "urlRegex", ph: "^https://api\\.example\\.com/" }] },
  { key: "redirects",   label: "Redirect (URL regex → substitution)", cols: [{ f: "from", ph: "^https://a\\.com/(.*)" }, { f: "to", ph: "https://b.com/\\1" }] }
];

let state = { profiles: [], activeId: null, paused: false };
let persistTimer = null;

function uid() { return "p-" + crypto.randomUUID(); }

function activeProfile() {
  return state.profiles.find((p) => p.id === state.activeId) || state.profiles[0];
}

function newProfile(n) {
  return {
    id: uid(), title: "Profile " + n, color: COLORS[(n - 1) % COLORS.length], enabled: true,
    headers: [{ name: "", value: "", enabled: true }],
    respHeaders: [], urlFilters: [], redirects: []
  };
}

function schedulePersist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persist, 200);
}
async function persist() {
  await chrome.storage.local.set({
    profiles: state.profiles, paused: state.paused, activeId: state.activeId
  });
}

// ---- rendering ----------------------------------------------------------

function renderPause() {
  const btn = document.getElementById("pause");
  btn.textContent = state.paused ? "▶ Paused" : "❚❚ Pause";
  btn.classList.toggle("paused", state.paused);
}

function renderProfiles() {
  const bar = document.getElementById("profiles");
  bar.replaceChildren();
  for (const p of state.profiles) {
    const tab = document.createElement("div");
    tab.className = "tab" + (p.id === activeProfile()?.id ? " active" : "") + (p.enabled === false ? " off" : "");
    const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = p.color;
    const label = document.createElement("span"); label.textContent = p.title || "Untitled";
    tab.append(dot, label);
    tab.onclick = () => { state.activeId = p.id; schedulePersist(); render(); };
    bar.appendChild(tab);
  }
  const add = document.createElement("button");
  add.className = "add"; add.textContent = "+"; add.title = "Add profile";
  add.onclick = () => {
    const p = newProfile(state.profiles.length + 1);
    state.profiles.push(p); state.activeId = p.id; schedulePersist(); render();
  };
  bar.appendChild(add);
}

function makeRow(list, item, cols) {
  const row = document.createElement("div");
  row.className = "row" + (item.enabled === false ? " disabled" : "");

  const on = document.createElement("input");
  on.type = "checkbox"; on.checked = item.enabled !== false; on.title = "Enabled";
  on.onchange = () => { item.enabled = on.checked; row.classList.toggle("disabled", !on.checked); schedulePersist(); sync(); };
  row.appendChild(on);

  for (const c of cols) {
    const inp = document.createElement("input");
    inp.type = "text"; inp.placeholder = c.ph; inp.value = item[c.f] || "";
    inp.oninput = () => { item[c.f] = inp.value; schedulePersist(); sync(); };
    row.appendChild(inp);
  }

  const del = document.createElement("button");
  del.className = "del"; del.textContent = "✕"; del.title = "Remove";
  del.onclick = () => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); schedulePersist(); render(); };
  row.appendChild(del);
  return row;
}

function renderSections() {
  const main = document.getElementById("main");
  main.replaceChildren();
  const prof = activeProfile();
  if (!prof) return;

  for (const spec of SECTIONS) {
    const list = prof[spec.key] || (prof[spec.key] = []);
    const sec = document.createElement("div"); sec.className = "section";

    const head = document.createElement("div"); head.className = "head";
    const h2 = document.createElement("h2"); h2.textContent = spec.label;
    const add = document.createElement("button"); add.className = "add"; add.textContent = "+ Add";
    add.onclick = () => {
      const item = { enabled: true };
      for (const c of spec.cols) item[c.f] = "";
      list.push(item); schedulePersist(); render();
    };
    head.append(h2, add); sec.appendChild(head);

    if (!list.length) {
      const e = document.createElement("div"); e.className = "empty"; e.textContent = "None";
      sec.appendChild(e);
    } else {
      for (const item of list) sec.appendChild(makeRow(list, item, spec.cols));
    }
    main.appendChild(sec);
  }
}

function renderFooter() {
  const foot = document.getElementById("footer");
  foot.replaceChildren();
  const prof = activeProfile();
  if (!prof) return;

  const name = document.createElement("input");
  name.className = "name"; name.value = prof.title || ""; name.placeholder = "Profile name";
  name.oninput = () => { prof.title = name.value; schedulePersist(); renderProfiles(); };
  foot.appendChild(name);

  const sw = document.createElement("div"); sw.className = "swatches";
  for (const c of COLORS) {
    const s = document.createElement("div");
    s.className = "sw" + (prof.color === c ? " sel" : ""); s.style.background = c; s.title = c;
    s.onclick = () => { prof.color = c; schedulePersist(); renderProfiles(); renderFooter(); };
    sw.appendChild(s);
  }
  foot.appendChild(sw);

  const enable = document.createElement("label"); enable.className = "enable";
  const ecb = document.createElement("input"); ecb.type = "checkbox"; ecb.checked = prof.enabled !== false;
  ecb.onchange = () => { prof.enabled = ecb.checked; schedulePersist(); renderProfiles(); sync(); };
  enable.append(ecb, document.createTextNode("Enabled"));
  foot.appendChild(enable);

  const trash = document.createElement("button");
  trash.className = "trash"; trash.textContent = "🗑"; trash.title = "Delete profile";
  trash.onclick = () => {
    if (state.profiles.length <= 1) return;
    state.profiles = state.profiles.filter((p) => p.id !== prof.id);
    state.activeId = state.profiles[0].id; schedulePersist(); render();
  };
  foot.appendChild(trash);
}

function render() { renderPause(); renderProfiles(); renderSections(); renderFooter(); }

// Nudge the service worker to rebuild rules immediately (storage change also does this).
function sync() { try { chrome.runtime.sendMessage({ type: "sync" }); } catch {} }

document.getElementById("pause").onclick = () => { state.paused = !state.paused; schedulePersist(); renderPause(); sync(); };

// ---- init ---------------------------------------------------------------

async function init() {
  const data = await chrome.storage.local.get(["profiles", "paused", "activeId"]);
  state.profiles = Array.isArray(data.profiles) && data.profiles.length ? data.profiles : [newProfile(1)];
  state.paused = !!data.paused;
  state.activeId = data.activeId && state.profiles.some((p) => p.id === data.activeId)
    ? data.activeId : state.profiles[0].id;
  render();
  await persist();
}
init();

// End-to-end verification of the clean-rewrite extension.
// Chrome 150 ignores the --load-extension flag, so we load via the CDP
// Extensions domain (Extensions.loadUnpacked), seed a header profile through
// Extensions.setStorageItems (which wakes the service worker to rebuild DNR
// rules), then navigate a normal tab to a local echo server and confirm the
// injected request header actually arrives.

import { spawn } from "node:child_process";
import http from "node:http";

const EXT = "/Users/heungjun/rockheung/modheader-analysis/clean-rewrite";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CDP_PORT = 9460;
const ECHO_PORT = 7777;
const USER_DATA = process.argv[2];
const TEST_HEADER = "x-clean-test";
const TEST_VALUE = "hello-from-cleanheader";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const httpGet = (p) => new Promise((res, rej) => {
  http.get(`http://127.0.0.1:${CDP_PORT}${p}`, (r) => { let d = ""; r.on("data", (c) => d += c); r.on("end", () => res(d)); }).on("error", rej);
});

class CDP {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = resolve;
      this.ws.onerror = (e) => reject(new Error("ws: " + (e.message || e)));
      this.ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && this.pending.has(m.id)) {
          const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id);
          m.error ? reject(new Error(m.method + " " + JSON.stringify(m.error))) : resolve(m.result);
        }
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function waitTarget(pred, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const hit = JSON.parse(await httpGet("/json")).find(pred); if (hit) return hit; } catch {}
    await sleep(300);
  }
  throw new Error("timeout waiting for target");
}
async function evalIn(cdp, expr) {
  const r = await cdp.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

let chrome;
async function main() {
  chrome = spawn(CHROME, [
    `--remote-debugging-port=${CDP_PORT}`, "--remote-allow-origins=*",
    `--user-data-dir=${USER_DATA}`,
    "--enable-unsafe-extension-debugging",
    "--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-background-networking",
    "--headless=new", "--disable-gpu", "about:blank"
  ], { stdio: "ignore" });
  console.log("chrome pid:", chrome.pid);

  let ver;
  for (let i = 0; i < 30; i++) { try { ver = JSON.parse(await httpGet("/json/version")); break; } catch { await sleep(300); } }
  console.log("browser:", ver.Browser);
  const browser = new CDP(ver.webSocketDebuggerUrl);
  await browser.connect();

  // 1. Load the unpacked extension via CDP.
  const loaded = await browser.send("Extensions.loadUnpacked", { path: EXT });
  const extId = loaded.id;
  console.log("loaded extension id:", extId);

  // 2. Open the popup (extension context) and seed a header profile there.
  const profile = {
    id: "test", title: "test", color: "#4a9ee8", enabled: true,
    headers: [{ name: TEST_HEADER, value: TEST_VALUE, enabled: true }],
    respHeaders: [], urlFilters: [], redirects: []
  };
  const { targetId: popupId } = await browser.send("Target.createTarget", { url: `chrome-extension://${extId}/popup.html` });
  const pt = await waitTarget((t) => (t.id || t.targetId) === popupId);
  const ext = new CDP(pt.webSocketDebuggerUrl); await ext.connect(); await ext.send("Runtime.enable");
  await sleep(300);
  const ctxOk = await evalIn(ext, `typeof chrome!=='undefined' && !!chrome.declarativeNetRequest`);
  if (!ctxOk) throw new Error("FAIL: popup not in extension context");
  await evalIn(ext, `new Promise(r=>chrome.storage.local.set(${JSON.stringify({ profiles: [profile] })},()=>r(1)))`);

  // 3. Confirm DNR rules were built (background.js storage.onChanged -> sync).
  let rules = [];
  for (let i = 0; i < 40; i++) {
    rules = await evalIn(ext, `new Promise(r=>chrome.declarativeNetRequest.getDynamicRules(x=>r(x)))`);
    if (rules.length) break; await sleep(200);
  }
  console.log("dynamic rules:", JSON.stringify(rules));
  if (!rules.length) throw new Error("FAIL: no DNR rule built from storage (background sync broken)");

  // 4. Navigate a normal tab to the echo server; inspect received headers.
  const { targetId } = await browser.send("Target.createTarget", { url: `http://127.0.0.1:${ECHO_PORT}/` });
  const t = await waitTarget((x) => (x.id || x.targetId) === targetId);
  const page = new CDP(t.webSocketDebuggerUrl); await page.connect();
  await page.send("Page.enable"); await page.send("Runtime.enable");
  await page.send("Page.navigate", { url: `http://127.0.0.1:${ECHO_PORT}/` });
  await sleep(1500);
  const mainFrame = await evalIn(page, `document.getElementById('h')?document.getElementById('h').textContent:''`);
  const gotMain = JSON.parse(mainFrame || "{}")[TEST_HEADER];
  console.log("main_frame header:", gotMain);

  // 5. AJAX check: fetch (xmlhttprequest) from the page and inspect what the server got.
  const ajaxBody = await evalIn(page,
    `fetch('http://127.0.0.1:${ECHO_PORT}/ajax',{cache:'no-store'}).then(r=>r.text())`);
  const ajaxHeaders = JSON.parse((ajaxBody.match(/<pre id="h">([\s\S]*?)<\/pre>/) || [, "{}"])[1]);
  const gotAjax = ajaxHeaders[TEST_HEADER];
  console.log("ajax(fetch) header:", gotAjax);

  ext.close(); page.close(); browser.close();
  const okMain = gotMain === TEST_VALUE, okAjax = gotAjax === TEST_VALUE;
  if (okMain && okAjax) {
    console.log(`\n✅ PASS: header injected on BOTH main_frame and AJAX(fetch). ${TEST_HEADER}=${TEST_VALUE}`);
    return 0;
  }
  console.log(`\n❌ FAIL: main_frame=${JSON.stringify(gotMain)} ajax=${JSON.stringify(gotAjax)}`);
  return 1;
}

main()
  .then((c) => { if (chrome) chrome.kill("SIGTERM"); process.exit(c); })
  .catch((e) => { console.error("ERROR:", e.message || e); if (chrome) chrome.kill("SIGTERM"); process.exit(2); });

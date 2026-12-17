"use strict";
// TV Trackpad - Unfolded Circle custom integration
// Serves a swipe trackpad page (shown in a web view on the remote) and forwards
// pointer movement, clicks, scrolling and buttons to an LG webOS TV.

const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const WebSocket = require("ws");
const uc = require("@unfoldedcircle/integration-api");

const PAGE_PORT = 10777;
const PAGE_HOST = "127.0.0.1";
const LOG = (...a) => console.log(new Date().toISOString(), "[trackpad]", ...a);

const driver = new uc.IntegrationAPI();
const cfgFile = () => path.join(driver.getConfigDirPath(), "tv_trackpad.json");

let cfg = { tv_ip: "", client_key: "", page_token: "" };
function loadCfg() {
  try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile(), "utf8"))); } catch (_) {}
  if (!cfg.page_token) { cfg.page_token = crypto.randomBytes(18).toString("hex"); saveCfg(); }
}
function saveCfg() {
  try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch (e) { LOG("save failed", e.message); }
}

// ---------------------------------------------------------------- LG webOS
// Signed manifest used by the open-source webOS clients (aiowebostv, lgtv2, PyWebOSTV);
// the TV needs it before it grants the pointer-input permission.
const SIGNATURE =
  "eyJhbGdvcml0aG0iOiJSU0EtU0hBMjU2Iiwia2V5SWQiOiJ0ZXN0LXNpZ25pbmctY2VydCIsInNpZ25hdHVyZVZlcnNpb24iOjF9." +
  "hrVRgjCwXVvE2OOSpDZ58hR+59aFNwYDyjQgKk3auukd7pcegmE2CzPCa0bJ0ZsRAcKkCTJrWo5iDzNhMBWRyaMOv5zWSrthlf7G128qvIlpMT0YNY+n/FaOHE73uLrS/g7swl3/qH/BGFG2Hu4RlL48eb3lLKqTt2xKHdCs6Cd4RMfJPYnzgvI4BNrFUKsjkcu+WD4OO2A27Pq1n50cMchmcaXadJhGrOqH5YmHdOCj5NSHzJYrsW0HPlpuAx/ECMeIZYDh6RMqaFM2DXzdKX9NmmyqzJ3o/0lkk/N97gfVRLW5hA29yeAwaCViZNCP8iC9aO0q9fQojoa7NQnAtw==";
const PERMS = ["LAUNCH", "LAUNCH_WEBAPP", "APP_TO_APP", "CLOSE", "TEST_OPEN", "TEST_PROTECTED", "CONTROL_AUDIO",
  "CONTROL_DISPLAY", "CONTROL_INPUT_JOYSTICK", "CONTROL_INPUT_MEDIA_RECORDING", "CONTROL_INPUT_MEDIA_PLAYBACK",
  "CONTROL_INPUT_TV", "CONTROL_POWER", "READ_APP_STATUS", "READ_CURRENT_CHANNEL", "READ_INPUT_DEVICE_LIST",
  "READ_NETWORK_STATE", "READ_RUNNING_APPS", "READ_TV_CHANNEL_LIST", "WRITE_NOTIFICATION_TOAST", "READ_POWER_STATE",
  "READ_COUNTRY_INFO", "CONTROL_INPUT_TEXT", "CONTROL_MOUSE_AND_KEYBOARD", "READ_INSTALLED_APPS", "READ_SETTINGS"];
const SIGNED_PERMS = ["TEST_SECURE", "CONTROL_INPUT_TEXT", "CONTROL_MOUSE_AND_KEYBOARD", "READ_INSTALLED_APPS",
  "READ_LGE_SDX", "READ_NOTIFICATIONS", "SEARCH", "WRITE_SETTINGS", "WRITE_NOTIFICATION_ALERT", "CONTROL_POWER",
  "READ_CURRENT_CHANNEL", "READ_RUNNING_APPS", "READ_UPDATE_INFO", "UPDATE_FROM_REMOTE_APP",
  "READ_LGE_TV_INPUT_EVENTS", "READ_TV_CURRENT_TIME"];

function registrationMsg(signed, key) {
  const manifest = { appVersion: "1.1", manifestVersion: 1, permissions: PERMS.slice() };
  if (signed) {
    manifest.signatures = [{ signature: SIGNATURE, signatureVersion: 1 }];
    manifest.signed = {
      appId: "com.lge.test", created: "20140509",
      localizedAppNames: { "": "LG Remote App" }, localizedVendorNames: { "": "LG Electronics" },
      permissions: SIGNED_PERMS, serial: "2f930e2d2cfe083771f68e4fe7bb07", vendorId: "com.lge",
    };
  } else {
    manifest.permissions = [...new Set([...PERMS, ...SIGNED_PERMS])].sort();
  }
  const payload = { forcePairing: false, pairingType: "PROMPT", manifest };
  if (key) payload["client-key"] = key;
  return { type: "register", id: "register_0", payload };
}

// The TV uses a self-signed certificate on port 3001, so it can't be verified.
function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 4000 });
    const t = setTimeout(() => { ws.terminate(); reject(new Error("timeout " + url)); }, 5000);
    ws.once("open", () => { clearTimeout(t); resolve(ws); });
    ws.once("error", (e) => { clearTimeout(t); reject(e); });
  });
}

class LgTv {
  constructor() { this.main = null; this.pointer = null; this.connecting = null; this.reqId = 1; this.pending = new Map(); this.status = "idle"; }

  async connectMain(ip) {
    let ws;
    try { ws = await openWs(`wss://${ip}:3001`); } catch (e) { LOG("wss failed:", e.message); ws = await openWs(`ws://${ip}:3000`); }
    ws.on("message", (data) => {
      let m; try { m = JSON.parse(data.toString()); } catch (_) { return; }
      const p = this.pending.get(m.id);
      if (p) p(m);
    });
    ws.on("close", (code) => { evlog("main connection closed", code); if (this.main === ws) { this.main = null; this.pointer = null; setStatus("disconnected"); } });
    ws.on("error", () => {});
    return ws;
  }

  waitFor(id, timeoutMs, accept) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error("timeout waiting for " + id)); }, timeoutMs);
      this.pending.set(id, (m) => {
        if (accept && !accept(m)) return;
        clearTimeout(t); this.pending.delete(id); resolve(m);
      });
    });
  }

  async register(ws, key, onPrompt) {
    for (const signed of [true, false]) {
      const waiter = this.waitFor("register_0", 60000, (m) => m.type !== "response" || m.payload?.pairingType !== "PROMPT"
        ? true : (onPrompt && onPrompt(), false));
      ws.send(JSON.stringify(registrationMsg(signed, key)));
      const r = await waiter;
      if (r.type === "registered") return r.payload?.["client-key"] || key;
      LOG("register error (signed=" + signed + "):", r.error);
    }
    throw new Error("TV refused registration");
  }

  async request(uri, payload = {}) {
    const id = "req_" + this.reqId++;
    const w = this.waitFor(id, 5000);
    this.main.send(JSON.stringify({ id, type: "request", uri: "ssap://" + uri, payload }));
    const r = await w;
    if (r.type === "error") throw new Error(r.error);
    return r.payload || {};
  }

  async pair(ip, onPrompt) {
    const ws = await this.connectMain(ip);
    try {
      const key = await this.register(ws, cfg.client_key || undefined, onPrompt);
      this.main = ws;
      return key;
    } catch (e) { ws.close(); throw e; }
  }

  async ensure() {
    if (this.pointer && this.pointer.readyState === WebSocket.OPEN) return;
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      if (!cfg.tv_ip || !cfg.client_key) throw new Error("not paired");
      setStatus("connecting");
      if (!this.main || this.main.readyState !== WebSocket.OPEN) {
        evlog("main connection (re)opening");
        const key = await this.pair(cfg.tv_ip);
        if (key && key !== cfg.client_key) { cfg.client_key = key; saveCfg(); }
      }
      const res = await this.request("com.webos.service.networkinput/getPointerInputSocket");
      const ptr = await openWs(res.socketPath);
      ptrOpened++; evlog("pointer socket opened (#" + ptrOpened + ")");
      ptr.on("close", (code, reason) => { evlog("pointer socket closed", code, String(reason || "").slice(0, 40)); if (this.pointer === ptr) { this.pointer = null; setStatus("disconnected"); } });
      ptr.on("error", () => {});
      this.pointer = ptr;
      setStatus("connected");
    })().finally(() => { this.connecting = null; });
    return this.connecting;
  }

  async send(msg) {
    try {
      await this.ensure();
      this.pointer.send(msg);
    } catch (e) { setStatus("error: " + e.message); }
  }
  move(dx, dy) { if (dx || dy) { movesSent++; sumX += dx; sumY += dy; absX += Math.abs(dx); return this.send(`type:move\ndx:${dx}\ndy:${dy}\ndown:0\n\n`); } }
  click() { return this.send("type:click\n\n"); }
  scroll(dx, dy) { return this.send(`type:scroll\ndx:${dx}\ndy:${dy}\n\n`); }
  button(name) { return this.send(`type:button\nname:${name}\n\n`); }
}
const tv = new LgTv();

// ---------------------------------------------------------------- diagnostics log
// A short log kept by the integration (the "TV Trackpad log" sensor): pointer connection opens and
// closes (with the TV's close code), page connections and moves per second, to find out why the TV
// pointer jumps back to the centre (the TV re-centres it for every new pointer session).
const evLines = []; let movesSent = 0, ptrOpened = 0, sumX = 0, sumY = 0, absX = 0;
function evlog(...a) {
  const t = new Date().toTimeString().slice(0, 8);
  evLines.unshift(t + " " + a.join(" ")); evLines.length = Math.min(evLines.length, 16);
  LOG("ev", a.join(" "));
  try { driver.updateEntityAttributes("tv_trackpad_log", { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: evLines.join(" | ").slice(0, 1500) }); } catch (_) {}
}
// net and total horizontal distance: if net is near 0 while total is large, the moves cancel out
setInterval(() => { if (movesSent) { evlog("moves/10s:", movesSent, "net", sumX + "," + sumY, "total x", absX); movesSent = 0; sumX = sumY = absX = 0; } }, 10000);

// ---------------------------------------------------------------- page server
const clients = new Set();
function setStatus(s) {
  if (tv.status === s) return;
  tv.status = s; LOG("status", s); evlog("status", s);
  for (const c of clients) { try { c.send(JSON.stringify({ t: "status", s })); } catch (_) {} }
}
function authorised(req) {
  const ck = req.headers.cookie || "";
  return ck.split(";").some((p) => p.trim() === "tpk=" + cfg.page_token);
}

const PAGE = fs.readFileSync(path.join(__dirname, "public", "index.html"));
const server = http.createServer((req, res) => {
  if (!authorised(req)) { res.writeHead(403); return res.end("forbidden"); }
  if (req.url === "/" || req.url.startsWith("/?")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    return res.end(PAGE);
  }
  res.writeHead(404); res.end();
});
const wss = new WebSocket.Server({ noServer: true });
server.on("upgrade", (req, sock, head) => {
  if (!authorised(req) || !req.url.startsWith("/ws")) { sock.destroy(); return; }
  wss.handleUpgrade(req, sock, head, (ws) => wss.emit("connection", ws));
});
const ALLOWED_BUTTONS = new Set(["UP", "DOWN", "LEFT", "RIGHT", "ENTER", "BACK", "HOME", "EXIT", "MENU", "INFO", "PLAY", "PAUSE", "STOP", "REWIND", "FASTFORWARD", "VOLUMEUP", "VOLUMEDOWN", "MUTE"]);
wss.on("connection", (ws) => {
  clients.add(ws); evlog("page open");
  ws.send(JSON.stringify({ t: "status", s: tv.status }));
  tv.ensure().catch((e) => setStatus("error: " + e.message));
  ws.on("message", (data) => {
    let m; try { m = JSON.parse(data.toString()); } catch (_) { return; }
    if (m.t === "ping") { try { ws.send('{"t":"pong"}'); } catch (_) {} return; }
    const clamp = (v) => Math.max(-127, Math.min(127, Math.round(Number(v) || 0)));
    if (m.t === "m") tv.move(clamp(m.dx), clamp(m.dy));
    else if (m.t === "c") tv.click();
    else if (m.t === "s") tv.scroll(clamp(m.dx || 0), clamp(m.dy));
    else if (m.t === "b" && ALLOWED_BUTTONS.has(m.n)) tv.button(m.n);
    else if (m.t === "jump") evlog("jump ignored", Math.round(Number(m.dx) || 0) + "," + Math.round(Number(m.dy) || 0), "after", Number(m.ev) || 0, "events");
  });
  ws.on("close", () => { clients.delete(ws); evlog("page closed"); });
});

// ---------------------------------------------------------------- UC integration
function logEntity() {
  return new uc.Sensor("tv_trackpad_log", { en: "TV Trackpad log" }, {
    deviceClass: uc.SensorDeviceClasses.Custom,
    attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: evLines.join(" | ") || "-" },
  });
}
function webviewEntity() {
  return new uc.Webview("trackpad", { en: "TV Trackpad" }, {
    icon: "uc:mouse",
    attributes: { state: "ON" },
    options: {
      url: `http://${PAGE_HOST}:${PAGE_PORT}/`,
      cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
      background_color: "#0B0D12",
      zoom: 100,
      show_navigation: false,
      buttons: {
        DPAD_UP: { action: "key", key: "ArrowUp" },
        DPAD_DOWN: { action: "key", key: "ArrowDown" },
        DPAD_LEFT: { action: "key", key: "ArrowLeft" },
        DPAD_RIGHT: { action: "key", key: "ArrowRight" },
        DPAD_MIDDLE: { action: "key", key: "Enter" },
        CHANNEL_UP: { action: "key", key: "ChannelUp" },       // hold CH+ / CH− and slide to scroll
        CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
        // BACK is left alone so it still closes the full-screen view.
      },
    },
  });
}

async function setupHandler(msg) {
  if (msg instanceof uc.DriverSetupRequest) {
    const ip = (msg.setupData.tv_ip || "").trim();
    if (!ip) return new uc.SetupError("OTHER");
    cfg.tv_ip = ip; saveCfg();
    try {
      LOG("pairing with", ip);
      const key = await tv.pair(ip, () => LOG("waiting for the user to accept on the TV"));
      cfg.client_key = key; saveCfg();
      driver.clearAvailableEntities();
      driver.addAvailableEntity(webviewEntity()); driver.addAvailableEntity(logEntity());
      return new uc.SetupComplete();
    } catch (e) {
      LOG("pairing failed:", e.message);
      return new uc.SetupError(/timeout/i.test(e.message) ? "TIMEOUT" : "CONNECTION_REFUSED");
    }
  }
  return new uc.SetupComplete();
}

loadCfg();
driver.init(path.join(__dirname, "driver.json"), setupHandler);
if (cfg.client_key) { driver.addAvailableEntity(webviewEntity()); driver.addAvailableEntity(logEntity()); }
driver.on(uc.Events.Connect, async () => { await driver.setDeviceState(uc.DeviceStates.Connected); });
driver.on(uc.Events.Disconnect, async () => { await driver.setDeviceState(uc.DeviceStates.Disconnected); });
server.listen(PAGE_PORT, "0.0.0.0", () => LOG("trackpad page on port", PAGE_PORT));

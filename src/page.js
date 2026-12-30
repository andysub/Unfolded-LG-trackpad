"use strict";
// Serves the page to the remote's own web view, and takes what the page sends: movement, clicks, scrolling, buttons, settings.
const fs = require("fs");
const path = require("path");
const http = require("http");
const WebSocket = require("ws");
const config = require("./config");
const { cfg } = config;
const options = require("./options");
const tv = require("./tv");
const { LOG, evlog } = require("./log");
const { perform } = require("./actions");
const { core, ok } = require("./remote-api");

const PORT = 10777;
const HOST = "127.0.0.1"; // only the remote's own web view needs the page
const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, "driver.json"), "utf8")).version;
const URL = `http://${HOST}:${PORT}/`;

const clients = new Set();
const tell = (ws, m) => {
  try {
    ws.send(JSON.stringify(m));
  } catch (_) {}
};
const tellAll = (m) => clients.forEach((ws) => tell(ws, m));
tv.wanted = () => clients.size > 0;
tv.onStatus = (s) => tellAll({ t: "status", s });
const lists = () => ({ t: "tv", apps: tv.apps, inputs: tv.inputs });
tv.onLists = () => tellAll(lists());
// known: the TV does say when it has one. Then its silence means that the app draws a keyboard of its own, which takes no typing.
const textField = () => ({ t: "text", known: tv.tellsFields, on: !!tv.field, hidden: !!(tv.field && tv.field.hidden) });
tv.onText = () => tellAll(textField());
let changed = () => {}; // set by the driver: what to do when the theme changes

const authorised = (req) => (req.headers.cookie || "").split(";").some((p) => p.trim() === "tpk=" + cfg.page_token);
const asset = (f) => fs.readFileSync(path.join(__dirname, "public", f));
const FILES = {
  "/": ["text/html; charset=utf-8", asset("index.html")],
  "/style.css": ["text/css; charset=utf-8", asset("style.css")],
  "/themes/fire.jpg": ["image/jpeg", asset("themes/fire.jpg")],
  "/themes/miami.jpg": ["image/jpeg", asset("themes/miami.jpg")],
  "/app.js": ["text/javascript; charset=utf-8", require("./page-script")],
};
const server = http.createServer((req, res) => {
  if (!authorised(req)) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  const name = req.url.split("?")[0];
  if (!Object.hasOwn(FILES, name)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "Content-Type": FILES[name][0], "Cache-Control": "no-store" });
  res.end(FILES[name][1]);
});

const wss = new WebSocket.Server({ noServer: true });
server.on("upgrade", (req, sock, head) => {
  if (!authorised(req) || !req.url.startsWith("/ws")) {
    sock.destroy();
    return;
  }
  wss.handleUpgrade(req, sock, head, (ws) => wss.emit("connection", ws));
});

const whole = (v) => Math.round(Number(v) || 0);
// Sent to the TV in steps of at most STEP. A fast finger does more than that between two messages: then it is several steps.
const STEP = 127,
  MOST = 3000;
const inSteps = (does) => (m) => {
  const x = Math.max(-MOST, Math.min(MOST, whole(m.dx))),
    y = Math.max(-MOST, Math.min(MOST, whole(m.dy))),
    n = Math.ceil(Math.max(Math.abs(x), Math.abs(y)) / STEP);
  for (let i = 1, px = 0, py = 0; i <= n; i++) {
    const tx = Math.round((x * i) / n),
      ty = Math.round((y * i) / n);
    does(tx - px, ty - py);
    px = tx;
    py = ty;
  }
};
// What the page can send, by its "t".
const TAKES = {
  ping: (m, ws) => tell(ws, { t: "pong" }),
  m: inSteps((dx, dy) => tv.move(dx, dy)),
  c: () => tv.click(),
  s: inSteps((dx, dy) => tv.scroll(dx, dy)),
  b: (m) => perform(tv, m.n),
  launch: (m) => tv.launch(m.id),
  input: (m) => tv.input(m.id),
  type: (m, ws) => typeof m.s === "string" && m.s && typed(ws, tv.type(m.s.slice(0, 200))),
  del: (m, ws) => typed(ws, tv.erase(Math.max(1, Math.min(200, whole(m.n) || 1)))),
  enter: (m, ws) => typed(ws, tv.enter()),
  take: (m, ws) => taken(ws, m.id),
  set: (m) => setOption(m.k, m.v),
  log: (m) => {
    const s = String(m.s).slice(0, 200);
    if (s.startsWith("keyboard open")) tv.whichApp("page: " + s);
    else evlog("page:", s);
  },
  jump: (m) => evlog("jump ignored", whole(m.dx) + "," + whole(m.dy), "after", whole(m.ev), "events"),
};
const typed = (ws, done) => done.then((good) => good || tell(ws, { t: "nofield" }));
function setOption(k, v) {
  const opt = options.change(cfg.opt, k, v);
  if (!opt) return;
  cfg.opt = opt;
  config.save();
  evlog("setting", k, v);
  tellAll({ t: "options", v: opt, version: VERSION });
  changed(k);
}
wss.on("connection", (ws) => {
  clients.add(ws);
  evlog("page open,", cfg.opt.theme + ", speed", cfg.opt.speed + ", aim", cfg.opt.aim);
  tell(ws, { t: "status", s: tv.status });
  tell(ws, { t: "options", v: cfg.opt, version: VERSION });
  tell(ws, lists());
  tell(ws, textField());
  tv.wake();
  if (waiting && Date.now() - waiting.at < 10000) tell(ws, { t: "btn", n: waiting.n });
  waiting = null;
  ws.on("message", (data) => {
    let m = null;
    try {
      m = JSON.parse(data.toString());
    } catch (_) {}
    if (m && typeof m === "object" && Object.hasOwn(TAKES, m.t)) TAKES[m.t](m, ws);
  });
  ws.on("error", () => {});
  ws.on("close", () => {
    clients.delete(ws);
    evlog("page closed");
  });
});

// A button of the remote for the page. The page is asked first and has to answer: after a sleep its connection may only look alive.
// So the button is done exactly once, by the page that answers, or by one that is opened for it.
const offers = new Map();
let offerId = 0,
  waiting = null; // a button for the page that is about to open
function button(n) {
  const ws = [...clients].reverse().find((c) => c.readyState === 1);
  if (!ws) return openPage(n);
  const id = ++offerId;
  offers.set(id, {
    ws,
    n,
    timer: setTimeout(() => {
      offers.delete(id);
      openPage(n);
    }, 600),
  });
  tell(ws, { t: "offer", id });
}
function taken(ws, id) {
  const o = offers.get(id);
  if (!o || o.ws !== ws) return;
  clearTimeout(o.timer);
  offers.delete(id);
  tell(ws, { t: "btn", n: o.n });
}
async function openPage(n) {
  if (!cfg.api_key) return evlog("no page is open for", n);
  waiting = { n, at: Date.now() };
  try {
    const r = await core("PUT", "/entities/tv_trackpad.main.trackpad/command", { body: { cmd_id: "webview.open" } });
    evlog("opening the trackpad for", n, ok(r) ? "" : "-> " + r.status);
  } catch (e) {
    evlog("opening the trackpad failed:", e.message);
  }
}

module.exports = {
  URL,
  button,
  onChange: (fn) => (changed = fn),
  start: () => server.listen(PORT, HOST, () => LOG("trackpad page on port", PORT)),
};

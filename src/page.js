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

const PORT = 10777;
const HOST = "127.0.0.1"; // only the remote's own web view needs the page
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

const authorised = (req) => (req.headers.cookie || "").split(";").some((p) => p.trim() === "tpk=" + cfg.page_token);
const asset = (f) => fs.readFileSync(path.join(__dirname, "public", f));
const FILES = {
  "/": ["text/html; charset=utf-8", asset("index.html")],
  "/style.css": ["text/css; charset=utf-8", asset("style.css")],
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

const BUTTONS = new Set(
  "UP DOWN LEFT RIGHT ENTER BACK HOME EXIT MENU INFO PLAY PAUSE STOP REWIND FASTFORWARD VOLUMEUP VOLUMEDOWN MUTE".split(" "),
);
const whole = (v) => Math.round(Number(v) || 0);
const step = (v) => Math.max(-127, Math.min(127, whole(v)));
// What the page can send, by its "t".
const TAKES = {
  ping: (m, ws) => tell(ws, { t: "pong" }),
  m: (m) => tv.move(step(m.dx), step(m.dy)),
  c: () => tv.click(),
  s: (m) => tv.scroll(step(m.dx), step(m.dy)),
  b: (m) => BUTTONS.has(m.n) && tv.button(m.n),
  set: (m) => setOption(m.k, m.v),
  log: (m) => evlog("page:", String(m.s).slice(0, 200)),
  jump: (m) => evlog("jump ignored", whole(m.dx) + "," + whole(m.dy), "after", whole(m.ev), "events"),
};
function setOption(k, v) {
  const opt = options.change(cfg.opt, k, v);
  if (!opt) return;
  cfg.opt = opt;
  config.save();
  evlog("setting", k, v);
  tellAll({ t: "options", v: opt });
}
wss.on("connection", (ws) => {
  clients.add(ws);
  evlog("page open");
  tell(ws, { t: "status", s: tv.status });
  tell(ws, { t: "options", v: cfg.opt });
  tv.wake();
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

module.exports = { URL, start: () => server.listen(PORT, HOST, () => LOG("trackpad page on port", PORT)) };

"use strict";
// Starts the built integration against a stand-in for the TV, and records what the TV would get.
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawn } = require("child_process"),
  WebSocket = require("ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const COOKIE = "page-cookie",
  PAGE = 10777,
  API = 9124;

// The TV: ws://…:3000 for pairing and requests, and a socket of its own for the pointer.
function fakeTv() {
  const tv = { got: [], keys: [], asks: false, accept: true, open: 0 };
  const main = new WebSocket.Server({ port: 3000, host: "127.0.0.1" }),
    pointer = new WebSocket.Server({ port: 3002, host: "127.0.0.1" });
  main.on("connection", (ws) => {
    tv.main = ws;
    ws.on("message", (d) => {
      const m = JSON.parse(d);
      if (m.type === "register") {
        tv.keys.push(m.payload["client-key"]);
        if (!tv.accept) return ws.send(JSON.stringify({ id: m.id, type: "error", error: "403 cancelled" }));
        if (tv.asks) ws.send(JSON.stringify({ id: m.id, type: "response", payload: { pairingType: "PROMPT" } }));
        return ws.send(JSON.stringify({ id: m.id, type: "registered", payload: { "client-key": "tv-key" } }));
      }
      if (/getPointerInputSocket/.test(m.uri))
        ws.send(JSON.stringify({ id: m.id, type: "response", payload: { socketPath: "ws://127.0.0.1:3002/p" } }));
    });
  });
  pointer.on("connection", (ws) => {
    tv.open++;
    tv.pointer = ws;
    ws.on("message", (d) => tv.got.push(Object.fromEntries([...String(d).matchAll(/^(\w+):(.*)$/gm)].map((x) => [x[1], x[2]]))));
  });
  tv.stop = () => {
    for (const s of [main, pointer]) {
      s.clients.forEach((c) => c.terminate());
      s.close();
    }
  };
  // what came since the last time
  tv.take = async (ms = 150) => {
    await sleep(ms);
    return tv.got.splice(0);
  };
  return tv;
}
const total = (got, axis) => got.filter((m) => m.type === "move").reduce((a, m) => a + Number(m["d" + axis]), 0);

async function start({ cfg = { tv_ip: "127.0.0.1", client_key: "tv-key" } } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tvtp-")),
    file = path.join(dir, "tv_trackpad.json");
  fs.writeFileSync(file, JSON.stringify({ page_token: COOKIE, ...cfg }));
  const tv = fakeTv(),
    child = spawn(process.execPath, [path.join(__dirname, "../build/bin/driver.js")], {
      env: { ...process.env, UC_CONFIG_HOME: dir, UC_INTEGRATION_HTTP_PORT: String(API), UC_DISABLE_MDNS_PUBLISH: "true" },
    });
  let out = "",
    code = null;
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  child.on("exit", (c) => (code = c));
  for (let i = 0; i < 80 && !/trackpad page on port/.test(out); i++) await sleep(50);
  return {
    tv,
    running: () => code === null,
    out: () => out,
    saved: () => JSON.parse(fs.readFileSync(file, "utf8")),
    stop: async () => {
      if (code === null) {
        child.kill();
        for (let i = 0; i < 40 && code === null && !child.signalCode; i++) await sleep(50);
      }
      tv.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
async function withApp(opt, fn) {
  const app = await start(opt);
  try {
    await fn(app);
  } finally {
    await app.stop();
  }
}
// The page's connection, without the page.
async function page() {
  const ws = new WebSocket(`ws://127.0.0.1:${PAGE}/ws`, { headers: { Cookie: "tpk=" + COOKIE } });
  ws.got = [];
  ws.on("message", (d) => ws.got.push(JSON.parse(d)));
  await new Promise((r, x) => ws.on("open", r).on("error", x));
  ws.say = (o) => ws.send(JSON.stringify(o));
  await sleep(300);
  return ws;
}
module.exports = { sleep, start, withApp, page, total, COOKIE, PAGE, API };

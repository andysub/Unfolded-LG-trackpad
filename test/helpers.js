"use strict";
// Starts the built integration against a stand-in for the TV, and records what the TV would get.
const fs = require("fs"),
  http = require("http"),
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
  const tv = { got: [], keys: [], asks: false, accept: true, open: 0, text: true, calls: [] };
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
        return ws.send(JSON.stringify({ id: m.id, type: "response", payload: { socketPath: "ws://127.0.0.1:3002/p" } }));
      if (m.type === "subscribe") {
        tv.subscribed = (tv.subscribed || 0) + 1;
        tv.unsubscribe = () => ws.send(JSON.stringify({ id: m.id, type: "error", error: "500 Application error" }));
        tv.field = (currentWidget) =>
          ws.send(JSON.stringify({ id: m.id, type: "response", payload: { focusChanged: true, currentWidget } }));
        return;
      }
      const uri = String(m.uri).replace("ssap://", ""),
        reply = (payload) => ws.send(JSON.stringify({ id: m.id, type: "response", payload: { returnValue: true, ...payload } }));
      if (/listLaunchPoints/.test(uri))
        return reply({
          launchPoints: [
            { id: "youtube.leanback.v4", title: "YouTube" },
            { id: "netflix", title: "Netflix" },
          ],
        });
      if (/getExternalInputList/.test(uri)) return reply({ devices: [{ id: "HDMI_1", label: "Player" }, { id: "HDMI_2" }] });
      if (/getServiceList/.test(uri)) return reply({});
      if (/getForegroundAppInfo/.test(uri)) return reply({ appId: "youtube.leanback.v4" });
      // like the TV this was seen on: silent if "replace" is a number
      if (/insertText/.test(uri) && "replace" in m.payload && typeof m.payload.replace !== "boolean") return;
      tv.calls.push([uri.split("/").pop(), m.payload]);
      reply(/ime/.test(uri) && !tv.text ? { returnValue: false, errorText: "no field" } : {});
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
// The remote's own API, with one activity or more. pin: of its web configurator.
function fakeRemote(R0) {
  const auth = { key: "k" };
  function own(q, b, reply) {
    const R = R0,
      u = q.url.split("?")[0].replace("/api", ""),
      m = q.method,
      json = () => {
        try {
          return JSON.parse(b);
        } catch (_) {
          return null;
        }
      };
    const act = /^\/activities\/([^/]+)(\/.*)?$/.exec(u),
      a = act && R.activities[decodeURIComponent(act[1])],
      rest = act && (act[2] || "");
    R.calls = R.calls || [];
    if (m !== "GET") R.calls.push(m + " " + u);
    if (u === "/intg/instances" && m === "GET") return (reply(R.instances), true);
    const ent = /^\/intg\/instances\/([^/]+)\/entities$/.exec(u);
    if (ent && m === "POST") {
      const i = R.instances.find((x) => x.integration_id === decodeURIComponent(ent[1]));
      if (!i || R.offered === false) return (reply({}, 404), true);
      for (const e of json()) R.known.push(i.integration_id + "." + e);
      return (reply(json(), 201), true);
    }
    if (u === "/resources/Icon" && m === "POST") {
      const f = /filename="([^"]+)"/.exec(b)[1];
      if (R.icons.includes(f)) return (reply({}, 422), true);
      if (!b.includes("PNG")) return (reply({}, 400), true);
      R.icons.push(f);
      return (reply([{ type: "Icon", id: f }], 201), true);
    }
    if (u === "/activities" && m === "GET")
      return (reply(Object.entries(R.activities).map(([entity_id, x]) => ({ entity_id, name: { en: x.name } }))), true);
    if (!act) return false;
    if (!a) return (reply({}, 404), true);
    if (rest === "" && m === "GET")
      return (
        reply({
          name: { en: a.name },
          options: {
            included_entities: a.entities.map((entity_id) => ({ entity_id })),
            button_mapping:
              "BACK HOME POWER VOLUME_UP VOLUME_DOWN DPAD_UP DPAD_LEFT DPAD_MIDDLE DPAD_RIGHT DPAD_DOWN CHANNEL_UP CHANNEL_DOWN MUTE RECORD MENU VOICE PREV STOP PLAY NEXT"
                .split(" ")
                .map((button) => ({ button, ...a.buttons[button] })),
          },
        }),
        true
      );
    if (rest === "" && m === "PATCH") {
      const ids = json().options.entity_ids;
      if (ids.some((x) => !R.known.includes(x) && !a.entities.includes(x))) return (reply({ code: "NOT_FOUND" }, 400), true);
      a.entities = ids;
      return (reply({}), true);
    }
    if (rest === "/ui/pages" && m === "GET") return (reply(a.pages), true);
    if (rest === "/ui/pages" && m === "POST") {
      const page = json(),
        all = [...a.pages, page].flatMap((x) => x.items || []);
      if (
        all.filter((x) => x.type === "webview").length > 1 ||
        all.some((x) => x.command && !a.entities.includes(x.command.entity_id)) ||
        all.some((x) => x.icon && x.icon.startsWith("custom:") && !R.icons.includes(x.icon.slice(7)))
      )
        return (reply({ code: "VALIDATION_ERROR" }, 400), true);
      page.page_id = "p" + (a.pages.length + 1);
      a.pages.push(page);
      return (reply({ page_id: page.page_id }, 201), true);
    }
    if (rest === "/ui/pages" && m === "PATCH") {
      a.pages = json().page_order.map((id) => a.pages.find((x) => x.page_id === id));
      return (reply({}), true);
    }
    const one = /^\/ui\/pages\/([^/]+)$/.exec(rest),
      btn = /^\/buttons\/([A-Z_]+)$/.exec(rest);
    if (one && m === "PATCH") {
      const page = a.pages.find((x) => x.page_id === one[1]),
        items = json().items;
      if (!page || items.some((x) => x.icon && x.icon.startsWith("custom:tvtp") && !R.icons.includes(x.icon.slice(7))))
        return (reply({}, 400), true);
      page.items = items;
      if (json().grid) page.grid = json().grid;
      return (reply({}), true);
    }
    if (btn && m === "PATCH") {
      a.buttons[btn[1]] = { ...a.buttons[btn[1]], ...json() };
      return (reply({}), true);
    }
    return false;
  }
  const server = http.createServer((q, r) => {
    const parts = [];
    q.on("data", (c) => parts.push(c));
    q.on("end", () => {
      const reply = (o, code = 200) => {
          r.writeHead(code, { "Content-Type": "application/json" });
          r.end(JSON.stringify(o));
        },
        b = Buffer.concat(parts).toString("latin1"),
        a = String(q.headers.authorization),
        basic = a === "Basic " + Buffer.from("web-configurator:1234").toString("base64");
      if (q.url === "/api/system") return reply({}, basic ? 200 : 401);
      if (q.url.startsWith("/api/auth/api_keys")) {
        if (!basic) return reply({}, 401);
        auth.key = "new-key";
        return reply({ api_key: auth.key }, 201);
      }
      if (a !== "Bearer " + auth.key) return reply({}, 401);
      if (own(q, b, reply)) return;
      if (/\/command$/.test(q.url)) R0.opened = (R0.opened || 0) + 1;
      reply({});
    });
  });
  return server;
}
const total = (got, axis) => got.filter((m) => m.type === "move").reduce((a, m) => a + Number(m["d" + axis]), 0);

async function start({
  cfg = { tv_ip: "127.0.0.1", client_key: "tv-key" },
  remote = { instances: [], known: [], icons: [], activities: {} },
} = {}) {
  const core = fakeRemote(remote);
  await new Promise((r) => core.listen(0, "127.0.0.1", r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tvtp-")),
    file = path.join(dir, "tv_trackpad.json");
  fs.writeFileSync(file, JSON.stringify({ page_token: COOKIE, ...cfg }));
  const tv = fakeTv(),
    child = spawn(process.execPath, [path.join(__dirname, "../build/bin/driver.js")], {
      env: {
        ...process.env,
        UC_CONFIG_HOME: dir,
        UC_INTEGRATION_HTTP_PORT: String(API),
        UC_DISABLE_MDNS_PUBLISH: "true",
        UC_CORE_PORT: String(core.address().port),
      },
    });
  let out = "",
    code = null;
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  child.on("exit", (c) => (code = c));
  for (let i = 0; i < 80 && !/trackpad page on port/.test(out); i++) await sleep(50);
  return {
    tv,
    remote,
    running: () => code === null,
    out: () => out,
    saved: () => JSON.parse(fs.readFileSync(file, "utf8")),
    stop: async () => {
      if (code === null) {
        child.kill();
        for (let i = 0; i < 40 && code === null && !child.signalCode; i++) await sleep(50);
      }
      tv.stop();
      core.closeAllConnections();
      core.close();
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
// The remote's side of the integration API: the setup, and commands.
async function uc() {
  const ws = new WebSocket(`ws://127.0.0.1:${API}`),
    seen = [];
  let id = 1;
  ws.on("message", (d) => seen.push(JSON.parse(d)));
  await new Promise((r, x) => ws.on("open", r).on("error", x));
  const ask = (msg, msg_data) => ws.send(JSON.stringify({ kind: "req", id: id++, msg, msg_data }));
  const until = async (f, ms = 12000) => {
    for (let t = 0; t < ms; t += 50) {
      const m = seen.findIndex(f);
      if (m >= 0) return seen.splice(m, 1)[0];
      await sleep(50);
    }
    throw new Error("the integration didn't answer");
  };
  const screen = async () => {
    const m = (await until((x) => x.msg === "driver_setup_change" && x.msg_data.state !== "SETUP")).msg_data,
      input = m.require_user_action && m.require_user_action.input;
    return input
      ? { title: input.title.en, fields: Object.fromEntries(input.settings.map((x) => [x.id, Object.values(x.field)[0]])) }
      : { state: m.state, error: m.error };
  };
  return {
    begin: (setup_data) => (ask("setup_driver", { reconfigure: false, setup_data }), screen()),
    answer: (input_values) => (ask("set_driver_user_data", { input_values }), screen()),
    entities: async () => {
      ask("get_available_entities", {});
      // the library first asks the remote which features it knows, and waits a while for an answer
      return (await until((x) => x.msg === "available_entities")).msg_data.available_entities;
    },
    // the remote subscribes to what its activities use; other entities take no commands
    subscribe: async () => {
      const mine = id;
      ask("subscribe_events", { entity_ids: ["trackpad", "tv_buttons", "tv_trackpad_log"] });
      return (await until((x) => x.req_id === mine)).code;
    },
    press: async (command, more = {}) => {
      const mine = id;
      ask("entity_command", { entity_type: "remote", entity_id: "tv_buttons", cmd_id: "send_cmd", params: { command, ...more } });
      return (await until((x) => x.req_id === mine)).code;
    },
    // what the log sensor shows
    log: async () => {
      ask("get_entity_states", {});
      const l = (await until((x) => x.msg === "entity_states")).msg_data;
      return l.find((e) => e.entity_id === "tv_trackpad_log").attributes.value;
    },
    close: () => ws.close(),
  };
}
module.exports = { uc, sleep, start, withApp, page, total, COOKIE, PAGE, API };

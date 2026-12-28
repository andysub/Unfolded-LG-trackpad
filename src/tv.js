"use strict";
// The link to the LG webOS TV: pairing, the pointer connection, keeping it alive and what goes over it.
const WebSocket = require("ws");
const config = require("./config");
const { cfg } = config;
const { LOG, evlog, countMove, count } = require("./log");

// Signed manifest used by the open-source webOS clients (aiowebostv, lgtv2, PyWebOSTV);
// the TV needs it before it grants the pointer-input permission.
const SIGNATURE =
  "eyJhbGdvcml0aG0iOiJSU0EtU0hBMjU2Iiwia2V5SWQiOiJ0ZXN0LXNpZ25pbmctY2VydCIsInNpZ25hdHVyZVZlcnNpb24iOjF9." +
  "hrVRgjCwXVvE2OOSpDZ58hR+59aFNwYDyjQgKk3auukd7pcegmE2CzPCa0bJ0ZsRAcKkCTJrWo5iDzNhMBWRyaMOv5zWSrthlf7G128qvIlpMT0YNY+n/FaOHE73uLrS/g7swl3/qH/BGFG2Hu4RlL48eb3lLKqTt2xKHdCs6Cd4RMfJPYnzgvI4BNrFUKsjkcu+WD4OO2A27Pq1n50cMchmcaXadJhGrOqH5YmHdOCj5NSHzJYrsW0HPlpuAx/ECMeIZYDh6RMqaFM2DXzdKX9NmmyqzJ3o/0lkk/N97gfVRLW5hA29yeAwaCViZNCP8iC9aO0q9fQojoa7NQnAtw==";
const PERMS = [
  "LAUNCH",
  "LAUNCH_WEBAPP",
  "APP_TO_APP",
  "CLOSE",
  "TEST_OPEN",
  "TEST_PROTECTED",
  "CONTROL_AUDIO",
  "CONTROL_DISPLAY",
  "CONTROL_INPUT_JOYSTICK",
  "CONTROL_INPUT_MEDIA_RECORDING",
  "CONTROL_INPUT_MEDIA_PLAYBACK",
  "CONTROL_INPUT_TV",
  "CONTROL_POWER",
  "READ_APP_STATUS",
  "READ_CURRENT_CHANNEL",
  "READ_INPUT_DEVICE_LIST",
  "READ_NETWORK_STATE",
  "READ_RUNNING_APPS",
  "READ_TV_CHANNEL_LIST",
  "WRITE_NOTIFICATION_TOAST",
  "READ_POWER_STATE",
  "READ_COUNTRY_INFO",
  "CONTROL_INPUT_TEXT",
  "CONTROL_MOUSE_AND_KEYBOARD",
  "READ_INSTALLED_APPS",
  "READ_SETTINGS",
];
const SIGNED_PERMS = [
  "TEST_SECURE",
  "CONTROL_INPUT_TEXT",
  "CONTROL_MOUSE_AND_KEYBOARD",
  "READ_INSTALLED_APPS",
  "READ_LGE_SDX",
  "READ_NOTIFICATIONS",
  "SEARCH",
  "WRITE_SETTINGS",
  "WRITE_NOTIFICATION_ALERT",
  "CONTROL_POWER",
  "READ_CURRENT_CHANNEL",
  "READ_RUNNING_APPS",
  "READ_UPDATE_INFO",
  "UPDATE_FROM_REMOTE_APP",
  "READ_LGE_TV_INPUT_EVENTS",
  "READ_TV_CURRENT_TIME",
];

function registrationMsg(signed, key) {
  const manifest = { appVersion: "1.1", manifestVersion: 1, permissions: PERMS.slice() };
  if (signed) {
    manifest.signatures = [{ signature: SIGNATURE, signatureVersion: 1 }];
    manifest.signed = {
      appId: "com.lge.test",
      created: "20140509",
      localizedAppNames: { "": "LG Remote App" },
      localizedVendorNames: { "": "LG Electronics" },
      permissions: SIGNED_PERMS,
      serial: "2f930e2d2cfe083771f68e4fe7bb07",
      vendorId: "com.lge",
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
    const t = setTimeout(() => {
      ws.terminate();
      reject(new Error("timeout " + url));
    }, 5000);
    ws.once("open", () => {
      clearTimeout(t);
      resolve(ws);
    });
    ws.once("error", (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

// The ways to send text, see typeOne.
const WAYS = [
  { name: "replace false", extra: { replace: false } },
  { name: "text only" },
  { name: "replace 0", extra: { replace: 0 } },
  { name: "a connection of its own", extra: { replace: false }, own: true },
];
// Page open but no link: try again after these pauses (the last one repeats).
const RETRY_MS = [1000, 2000, 3000, 5000, 10000];
const BEAT_MS = 2000,
  DEAD_MS = 6000;

class LgTv {
  constructor() {
    this.main = null;
    this.pointer = null;
    this.connecting = null;
    this.reqId = 1;
    this.status = "idle";
    this.wanted = () => false; // is a page open? only then the link is kept up
    this.onStatus = () => {};
    this.onLists = () => {}; // its apps and inputs are known
    this.onText = () => {}; // a text field has the focus, or no longer has
    this.apps = [];
    this.inputs = [];
    this.typing = { queue: [], busy: false, way: null, silentUntil: 0 };
    this.askAgain = null;
    this.field = null; // the text field: { hidden } or null
    this.opened = 0;
    this.gen = 0; // goes up when the link is dropped on purpose, so an attempt still running gives up
    this.tries = 0;
    this.lastTry = 0;
    this.retryT = null;
    this.asked = false; // the TV asked for permission and didn't get it: don't keep asking by ourselves
  }
  setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    evlog("status", s);
    this.onStatus(s);
  }
  get ready() {
    return !!this.pointer && this.pointer.readyState === WebSocket.OPEN;
  }

  async connectMain(ip) {
    let ws;
    try {
      ws = await openWs(`wss://${ip}:3001`);
    } catch (e) {
      LOG("wss failed:", e.message);
      ws = await openWs(`ws://${ip}:3000`);
    }
    ws.waiting = new Map();
    ws.heard = Date.now();
    ws.on("pong", () => {
      ws.heard = Date.now();
      ws.pongs = true;
    });
    ws.on("message", (data) => {
      ws.heard = Date.now();
      let m;
      try {
        m = JSON.parse(data.toString());
      } catch (_) {
        return;
      }
      if (!m) return;
      if (m.id === "keyboard") this.heardOfText(m);
      const p = ws.waiting.get(m.id);
      if (p) p(m);
    });
    ws.on("close", (code) => {
      if (this.main !== ws) return;
      evlog("main connection closed", code);
      this.drop();
      this.lost();
    });
    ws.on("error", () => {});
    return ws;
  }

  waitFor(ws, id, timeoutMs, accept) {
    return new Promise((resolve, reject) => {
      const done = (fn, v) => {
        clearTimeout(t);
        ws.waiting.delete(id);
        ws.off("close", gone);
        fn(v);
      };
      const gone = () => done(reject, new Error("connection closed"));
      const t = setTimeout(() => done(reject, new Error("timeout waiting for " + id)), timeoutMs);
      ws.once("close", gone);
      ws.waiting.set(id, (m) => {
        if (!accept || accept(m)) done(resolve, m);
      });
    });
  }

  async register(ws, key, onPrompt) {
    for (const signed of [true, false]) {
      const waiter = this.waitFor(ws, "register_0", 60000, (m) =>
        m.type !== "response" || m.payload?.pairingType !== "PROMPT" ? true : (onPrompt && onPrompt(), false),
      );
      ws.send(JSON.stringify(registrationMsg(signed, key)));
      const r = await waiter;
      if (r.type === "registered") return r.payload?.["client-key"] || key;
      LOG("register error (signed=" + signed + "):", r.error);
    }
    throw new Error("TV refused registration");
  }

  async request(uri, payload = {}, ms = 5000, ws = this.main) {
    const id = "req_" + this.reqId++;
    const w = this.waitFor(ws, id, ms);
    ws.send(JSON.stringify({ id, type: "request", uri: "ssap://" + uri, payload }));
    const r = await w;
    if (r.type === "error") throw new Error(r.error);
    return r.payload || {};
  }

  // Connects and registers. The caller decides what to do with the connection.
  async pair(ip, key, onPrompt) {
    const ws = await this.connectMain(ip);
    try {
      return { ws, key: await this.register(ws, key || undefined, onPrompt) };
    } catch (e) {
      ws.close();
      throw e;
    }
  }

  // Lets go of the current connection, if any.
  drop() {
    this.gen++;
    const { main, pointer } = this;
    this.main = this.pointer = null;
    const own = this.typing.own;
    this.typing.own = null;
    for (const s of [pointer, main, own])
      if (s)
        try {
          s.terminate();
        } catch (_) {}
  }
  // A freshly paired TV replaces the one before.
  adopt(ws) {
    this.drop();
    this.main = ws;
    this.connecting = null;
    this.asked = false;
    this.tries = 0;
  }

  lost() {
    this.setStatus("disconnected");
    this.retry();
  }
  retry() {
    clearTimeout(this.retryT);
    this.retryT = null;
    if (!this.wanted() || this.ready || this.asked) return;
    const wait = RETRY_MS[Math.min(this.tries, RETRY_MS.length - 1)];
    this.retryT = setTimeout(() => {
      this.retryT = null;
      if (this.wanted()) this.ensure().catch(() => {});
    }, wait);
  }

  // A page was opened: start afresh, whatever happened before.
  wake() {
    this.asked = false;
    this.tries = 0;
    if (this.main) this.main.heard = Date.now();
    this.ensure().catch(() => {});
  }

  // Makes sure there is a pointer connection. Failures end up in the status and are tried again while a page is open.
  ensure() {
    if (this.ready) return Promise.resolve();
    if (this.connecting) return this.connecting;
    clearTimeout(this.retryT);
    this.retryT = null;
    this.lastTry = Date.now();
    this.tries++;
    const attempt = this.open()
      .then(
        () => {
          this.tries = this.lastTry = 0; // the pause between tries is for a TV that isn't there
        },
        (e) => {
          if (this.connecting === attempt) {
            this.connecting = null;
            this.setStatus("error: " + e.message);
            this.retry();
          }
          throw e;
        },
      )
      .finally(() => {
        if (this.connecting === attempt) this.connecting = null;
      });
    return (this.connecting = attempt);
  }
  async open() {
    const gen = this.gen,
      stale = () => gen !== this.gen;
    if (!cfg.tv_ip || !cfg.client_key) {
      this.asked = true;
      throw new Error("not paired");
    }
    if (!this.status.startsWith("error")) this.setStatus("connecting"); // a TV that's off stays "not reachable" between tries
    if (!this.main || this.main.readyState !== WebSocket.OPEN) {
      const { ws, key } = await this.pair(cfg.tv_ip, cfg.client_key, () => {
        this.asked = true;
        this.setStatus("prompt");
      });
      if (stale()) {
        ws.close();
        throw new Error("superseded");
      }
      this.main = ws;
      this.asked = false;
      this.learn();
      if (key && key !== cfg.client_key) {
        cfg.client_key = key;
        config.save();
      }
    }
    const res = await this.request("com.webos.service.networkinput/getPointerInputSocket");
    const ptr = await openWs(res.socketPath);
    if (gen !== this.gen) {
      ptr.close();
      throw new Error("connection closed");
    }
    this.opened++;
    evlog("pointer socket opened (#" + this.opened + ")");
    ptr.on("close", (code, reason) => {
      if (this.pointer !== ptr) return;
      evlog("pointer socket closed", code, String(reason || "").slice(0, 40));
      this.pointer = null;
      this.lost();
    });
    ptr.on("error", () => {});
    this.pointer = ptr;
    if (this.main) this.main.heard = Date.now();
    this.setStatus("connected");
  }

  // What the TV has: its apps, its inputs, and word whenever a text field gets or loses the focus. Some TVs answer the last one
  // late or never, so nothing waits for any of this.
  learn() {
    const ws = this.main;
    this.request("com.webos.applicationManager/listLaunchPoints")
      .then((r) => {
        const l = (Array.isArray(r.launchPoints) ? r.launchPoints : []).filter((a) => a && typeof a.id === "string" && a.title);
        this.apps = l.map((a) => ({ id: a.id, name: String(a.title).slice(0, 40) }));
      })
      .catch((e) => evlog("no list of apps:", e.message))
      .then(() => this.request("tv/getExternalInputList"))
      .then((r) => {
        const l = (Array.isArray(r.devices) ? r.devices : []).filter((d) => d && typeof d.id === "string");
        this.inputs = l.map((d) => ({ id: d.id, name: String(d.label || d.id).slice(0, 40) }));
      })
      .catch((e) => evlog("no list of inputs:", e.message))
      .then(() => {
        if (this.main !== ws) return;
        evlog("TV has", this.apps.length, "apps,", this.inputs.length, "inputs");
        this.onLists();
      });
    this.typing.way = null;
    this.watchText();
  }
  watchText() {
    try {
      this.main.send(
        JSON.stringify({
          id: "keyboard",
          type: "subscribe",
          uri: "ssap://com.webos.service.ime/registerRemoteKeyboard",
          payload: { subscribe: true },
        }),
      );
    } catch (_) {}
  }
  heardOfText(m) {
    if (m.type === "error") {
      // seen when its keyboard service starts again, for example on another input: then nothing more would come
      if (!this.askAgain) evlog("the TV doesn't say when it has a text field:", m.error, "- asking again");
      clearTimeout(this.askAgain);
      this.askAgain = setTimeout(() => this.watchText(), 5000);
      this.askAgain.unref();
      return;
    }
    this.askAgain = null;
    const w = m.payload && m.payload.currentWidget;
    if (!w || typeof w !== "object") return;
    const had = !!this.field;
    this.field = w.focus ? { hidden: w.hiddenText === true } : null;
    if (had !== !!this.field) evlog("text field:", this.field ? "yes" : "no");
    this.onText(this.field);
  }

  launch(id) {
    if (this.apps.some((a) => a.id === id)) this.ask("system.launcher/launch", { id }).then((good) => good && evlog("opened app", id));
  }
  input(id) {
    if (this.inputs.some((d) => d.id === id))
      this.ask("tv/switchInput", { inputId: id }).then((good) => good && evlog("went to input", id));
  }
  // For the log: some apps don't take typing, so which one is in front?
  async whichApp(why) {
    try {
      evlog(why + ", app in front:", (await this.request("com.webos.applicationManager/getForegroundAppInfo")).appId || "?");
    } catch (e) {
      evlog(why + ", app in front unknown:", e.message);
    }
  }
  // Typing goes to whatever text field has the focus on the TV. Resolves to false if the TV didn't take it.
  // What is typed is never logged, only how often the TV took it.
  type(text) {
    return this.key("insertText", { text });
  }
  erase(count) {
    return this.key("deleteCharacters", { count });
  }
  enter() {
    return this.key("sendEnterKey", {});
  }
  // One at a time and in order. Letters typed while the TV is still busy with the last ones go together.
  key(what, payload) {
    if (!this.main || this.main.readyState !== WebSocket.OPEN) return Promise.resolve(false);
    if (Date.now() < this.typing.silentUntil) return Promise.resolve(false);
    const q = this.typing.queue,
      last = q[q.length - 1];
    if (last && last.what === what && what === "insertText") {
      last.payload.text += payload.text;
      return last.done;
    }
    const job = { what, payload };
    job.done = new Promise((r) => (job.tell = r));
    q.push(job);
    this.typeOn();
    return job.done;
  }
  async typeOn() {
    const t = this.typing;
    if (t.busy) return;
    t.busy = true;
    while (t.queue.length) {
      const job = t.queue.shift(),
        good = await this.typeOne(job).catch(() => false);
      job.tell(good);
      if (!good) for (const j of t.queue.splice(0)) j.tell(false);
    }
    t.busy = false;
  }
  // TVs differ in what they answer to: LG describes "replace" as true or false, other programs send a number, and a TV that
  // doesn't like something may not answer at all. So the first time every way is tried, and the one that works is kept.
  async typeOne({ what, payload }) {
    const uri = "com.webos.service.ime/" + what,
      t = this.typing,
      ways = t.way ? [t.way] : what === "insertText" ? WAYS : WAYS.filter((w) => !w.extra || w.own);
    for (const way of ways) {
      const t0 = Date.now();
      let own = null;
      try {
        if (way.own) {
          if (!t.own || t.own.readyState !== WebSocket.OPEN) t.own = (await this.pair(cfg.tv_ip, cfg.client_key, () => {})).ws;
          own = t.own;
        }
        const r = await this.request(
          uri,
          what === "insertText" ? { ...payload, ...way.extra } : payload,
          t.way ? 5000 : 1500,
          own || this.main,
        );
        if (r.returnValue === false) {
          this.whichApp("the TV refused " + what + " (" + (r.errorText || "no reason") + ")");
          return false;
        }
        if (!t.way && what === "insertText") {
          t.way = way;
          evlog("typing works with:", way.name + ",", Date.now() - t0, "ms");
        }
        count("typing", what + " taken");
        return true;
      } catch (e) {
        if (!t.way) evlog("typing,", what, way.name + ":", e.message.replace(/ for req_\d+/, ""));
      }
    }
    t.way = null;
    t.silentUntil = Date.now() + 3000; // don't try all of it again for every letter
    if (t.own) t.own.close();
    t.own = null;
    this.whichApp("the TV didn't answer to " + what);
    return false;
  }
  async ask(uri, payload) {
    if (!this.main || this.main.readyState !== WebSocket.OPEN) return false;
    try {
      const r = await this.request(uri, payload);
      if (r.returnValue !== false) {
        return true;
      }
      this.whichApp("the TV refused " + uri.split("/").pop() + " (" + (r.errorText || "no reason") + ")");
    } catch (e) {
      this.whichApp("the TV refused " + uri.split("/").pop() + " (" + e.message + ")");
    }
    return false;
  }

  // For a button pressed while no page is open: nobody looked after the connection since, so see first whether it is still alive.
  async awake() {
    const ws = this.main;
    if (this.wanted() || !ws || !this.ready || Date.now() - ws.heard < 4000) return;
    const asked = Date.now();
    try {
      ws.ping();
    } catch (_) {}
    for (let i = 0; i < 12 && ws.heard < asked; i++) await new Promise((r) => setTimeout(r, 50));
    if (ws.heard < asked && this.main === ws) {
      this.drop();
      this.lastTry = 0;
    }
  }

  // A TV that was unplugged or left the network doesn't close its connections, so ask it for a sign of life.
  beat() {
    const ws = this.main;
    if (!this.wanted() || !this.ready || !ws) return;
    if (Date.now() - ws.heard > DEAD_MS) {
      evlog("TV stopped answering");
      this.drop();
      this.lost();
      return;
    }
    try {
      ws.ping();
      // any answer counts, even an error, in case a TV doesn't answer pings
      if (!ws.pongs) ws.send(JSON.stringify({ id: "beat", type: "request", uri: "ssap://api/getServiceList" }));
    } catch (_) {}
  }

  // Movement, scrolling and clicks are for this moment: without a link they are dropped, not saved up.
  // A button press may wait a moment for the link to come back.
  send(msg, patient) {
    if (this.ready) {
      this.pointer.send(msg);
      return;
    }
    if (this.asked) return;
    const t0 = Date.now();
    if (!this.connecting && t0 - this.lastTry < 1000) return;
    this.ensure().then(
      () => {
        if (patient && Date.now() - t0 < 2500 && this.ready) this.pointer.send(msg);
      },
      () => {},
    );
  }
  move(dx, dy) {
    if (!dx && !dy) return;
    if (this.ready) countMove(dx, dy);
    this.send(`type:move\ndx:${dx}\ndy:${dy}\ndown:0\n\n`);
  }
  // patient: from a button of the remote, which may find the link asleep
  click(patient) {
    count("to the TV", "click");
    this.send("type:click\n\n", patient);
  }
  scroll(dx, dy) {
    this.send(`type:scroll\ndx:${dx}\ndy:${dy}\n\n`);
  }
  button(name) {
    count("to the TV", name);
    this.send(`type:button\nname:${name}\n\n`, true);
  }
}

module.exports = new LgTv();
module.exports.BEAT_MS = BEAT_MS;

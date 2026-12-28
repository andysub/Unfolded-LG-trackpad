"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("http"),
  WebSocket = require("ws");
const { sleep, withApp, page, COOKIE, PAGE, API } = require("./helpers");
const status = (ws) => ws.got.filter((m) => m.t === "status").pop().s;
const get = (url, cookie = "tpk=" + COOKIE) =>
  new Promise((r) =>
    http.get({ host: "127.0.0.1", port: PAGE, path: url, headers: { cookie } }, (q) => {
      let b = "";
      q.on("data", (d) => (b += d)).on("end", () => r({ code: q.statusCode, body: b, type: q.headers["content-type"] }));
    }),
  );

test("what the page sends reaches the TV as it should", () =>
  withApp({}, async ({ tv }) => {
    const ws = await page();
    assert.equal(status(ws), "connected");
    ws.say({ t: "m", dx: 5, dy: -3 });
    ws.say({ t: "c" });
    ws.say({ t: "s", dy: 40 });
    ws.say({ t: "b", n: "HOME" });
    ws.say({ t: "b", n: "POWER" }); // not one of ours
    assert.deepEqual(await tv.take(), [
      { type: "move", dx: "5", dy: "-3", down: "0" },
      { type: "click" },
      { type: "scroll", dx: "0", dy: "40" },
      { type: "button", name: "HOME" },
    ]);
  }));

test("malformed messages, from the page or the TV, don't stop it", () =>
  withApp({}, async (app) => {
    const ws = await page();
    for (const bad of [
      "null",
      "5",
      '"x"',
      "[]",
      "{",
      "",
      '{"t":"m"}',
      '{"t":"toString"}',
      '{"t":"__proto__"}',
      '{"t":"set"}',
      '{"t":"log"}',
    ])
      ws.send(bad);
    app.tv.main.send("null");
    app.tv.main.send("{");
    await app.tv.take(300);
    assert.ok(app.running(), app.out().slice(-500));
    ws.say({ t: "c" });
    assert.deepEqual(await app.tv.take(), [{ type: "click" }]);
  }));

test("the page needs its cookie, and gets its files", () =>
  withApp({}, async () => {
    assert.equal((await get("/", "")).code, 403);
    assert.equal((await get("/app.js", "tpk=wrong")).code, 403);
    assert.match((await get("/")).body, /id="pad"/);
    assert.match((await get("/app.js")).type, /javascript/);
    assert.match((await get("/style.css")).type, /css/);
    for (const no of ["/x", "/constructor", "/../driver.js"]) assert.equal((await get(no)).code, 404);
    await assert.rejects(new Promise((r, x) => new WebSocket(`ws://127.0.0.1:${PAGE}/ws`).on("open", r).on("error", x)));
  }));

test("settings are kept, told to every page, and nonsense is refused", () =>
  withApp({}, async (app) => {
    const a = await page(),
      b = await page();
    assert.deepEqual(a.got.find((m) => m.t === "options").v, { speed: "3", aim: "normal" });
    a.say({ t: "set", k: "aim", v: "light" });
    a.say({ t: "set", k: "aim", v: "silly" });
    a.say({ t: "set", k: "constructor", v: "x" });
    a.say({ t: "set", k: "speed", v: "5" });
    await sleep(150);
    assert.deepEqual(b.got.filter((m) => m.t === "options").pop().v, { speed: "5", aim: "light" });
    assert.deepEqual(app.saved().opt, { speed: "5", aim: "light" });
    assert.equal(app.saved().client_key, "tv-key", "the pairing stays");
  }));

test("it comes back by itself when the TV drops the link", () =>
  withApp({}, async ({ tv }) => {
    const ws = await page();
    tv.pointer.terminate();
    await sleep(150);
    assert.equal(status(ws), "disconnected");
    await sleep(1500);
    assert.equal(status(ws), "connected");
    assert.equal(tv.open, 2);
    tv.main.terminate();
    await sleep(1800);
    assert.equal(status(ws), "connected");
  }));

test("a TV that wants to ask first shows on the page", () =>
  withApp({}, async ({ tv }) => {
    tv.asks = true;
    const ws = await page();
    assert.ok(ws.got.some((m) => m.s === "prompt"));
    assert.equal(status(ws), "connected");
  }));

test("not set up yet: the page says so and nothing is tried", () =>
  withApp({ cfg: {} }, async ({ tv }) => {
    const ws = await page();
    assert.equal(status(ws), "error: not paired");
    assert.equal(tv.keys.length, 0);
  }));

test("setup pairs with the TV; a TV that refuses leaves the old one in place", () =>
  withApp({ cfg: { tv_ip: "10.0.0.9", client_key: "old" } }, async (app) => {
    const uc = new WebSocket(`ws://127.0.0.1:${API}`),
      events = [];
    await new Promise((r) => uc.on("open", r));
    uc.on("message", (d) => events.push(JSON.parse(d)));
    const setup = async () => {
      events.length = 0;
      uc.send(JSON.stringify({ kind: "req", id: 1, msg: "setup_driver", msg_data: { setup_data: { tv_ip: " 127.0.0.1 " } } }));
      await sleep(900);
      return events.filter((e) => e.msg === "driver_setup_change").pop().msg_data.state;
    };
    app.tv.accept = false;
    assert.equal(await setup(), "ERROR");
    assert.deepEqual([app.saved().tv_ip, app.saved().client_key], ["10.0.0.9", "old"]);
    app.tv.accept = true;
    assert.equal(await setup(), "OK");
    assert.deepEqual([app.saved().tv_ip, app.saved().client_key], ["127.0.0.1", "tv-key"]);
    uc.send(JSON.stringify({ kind: "req", id: 2, msg: "get_available_entities", msg_data: {} }));
    // the library first asks the remote which features it knows, and waits a while for an answer
    for (let i = 0; i < 100 && !events.some((e) => e.msg === "available_entities"); i++) await sleep(100);
    const got = events.find((e) => e.msg === "available_entities").msg_data.available_entities.map((e) => e.entity_id);
    assert.deepEqual(got.sort(), ["trackpad", "tv_trackpad_log"]);
  }));

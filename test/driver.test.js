"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("http"),
  WebSocket = require("ws");
const { sleep, withApp, page, uc, COOKIE, PAGE } = require("./helpers");
const { read } = require("../src/options"),
  DEFAULTS = read();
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
    assert.deepEqual(a.got.find((m) => m.t === "options").v, DEFAULTS);
    a.say({ t: "set", k: "aim", v: "light" });
    a.say({ t: "set", k: "aim", v: "silly" });
    a.say({ t: "set", k: "constructor", v: "x" });
    a.say({ t: "set", k: "speed", v: "5" });
    await sleep(150);
    assert.deepEqual(b.got.filter((m) => m.t === "options").pop().v, { ...DEFAULTS, speed: "5", aim: "light" });
    assert.deepEqual(app.saved().opt, { ...DEFAULTS, speed: "5", aim: "light" });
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
    const s = await uc();
    app.tv.accept = false;
    assert.equal((await s.begin({ tv_ip: " 127.0.0.1 " })).state, "ERROR");
    assert.deepEqual([app.saved().tv_ip, app.saved().client_key], ["10.0.0.9", "old"]);
    app.tv.accept = true;
    const q = await s.begin({ tv_ip: " 127.0.0.1 " });
    assert.match(q.fields.next.value.en, /web view widget/, "without the PIN: how to do it by hand");
    assert.equal((await s.answer({})).state, "OK");
    assert.deepEqual([app.saved().tv_ip, app.saved().client_key], ["127.0.0.1", "tv-key"]);
    assert.deepEqual((await s.entities()).map((e) => e.entity_id).sort(), ["trackpad", "tv_buttons", "tv_trackpad_log"]);
    s.close();
  }));

const remote = () => ({
  instances: [{ integration_id: "tv_trackpad.main", driver_id: "tv_trackpad" }],
  known: [],
  icons: [],
  activities: {
    a1: {
      name: "TV",
      entities: ["hass.main.light"],
      pages: [{ page_id: "p1", name: "Mine", items: [{ type: "text", text: "Hi" }] }],
      buttons: { VOLUME_UP: { short_press: { entity_id: "avr", cmd_id: "up" } }, BACK: { long_press: { entity_id: "avr", cmd_id: "x" } } },
    },
  },
});
test("with the PIN, the setup builds the page and only fills buttons that did nothing", () =>
  withApp({ remote: remote() }, async (app) => {
    const s = await uc(),
      a = app.remote.activities.a1;
    let q = await s.begin({ tv_ip: "", pin: "9" });
    assert.match(q.fields.info.value.en, /didn't accept that PIN/);
    q = await s.answer({ pin: "1234" });
    assert.equal(q.title, "Trackpad page");
    q = await s.answer({ activity: "a1", buttons: "yes" });
    assert.match(
      q.fields.next.value.en,
      /^TV has a new first page, Trackpad\. These did nothing there and now work on the TV: HOME, MENU, arrows, OK,/,
    );
    assert.equal((await s.answer({})).state, "OK");
    assert.ok(!JSON.stringify(app.saved()).includes("1234"), "the PIN isn't kept");
    assert.deepEqual(a.entities, ["hass.main.light", "tv_trackpad.main.trackpad", "tv_trackpad.main.tv_buttons"]);
    assert.deepEqual(
      a.pages.map((p) => p.name),
      ["Trackpad", "Mine"],
    );
    assert.deepEqual(
      a.pages[0].items.slice(1).map((i) => [i.icon, i.command.entity_id, i.command.params.command]),
      [
        ["keyboard", "KEYBOARD"],
        ["inputs", "INPUTS"],
        ["settings", "MENU"],
        ["mute", "MUTE"],
      ].map(([i, c]) => [`custom:tvtp-classic-${i}.png`, "tv_trackpad.main.tv_buttons", c]),
    );
    assert.equal(a.buttons.VOLUME_UP.short_press.entity_id, "avr");
    assert.equal(a.buttons.BACK.short_press, undefined);
    assert.equal(a.buttons.HOME.short_press.params.command, "HOME");
    assert.equal(a.buttons.CHANNEL_UP.short_press.params.command, "SCROLL_UP");
    // again: nothing twice, and no PIN needed
    q = await s.begin({ tv_ip: "" });
    q = await s.answer({ activity: "a1", buttons: "yes" });
    assert.match(q.fields.next.value.en, /has the trackpad already/);
    assert.equal(a.pages.length, 2);
    // the icons follow the theme
    const ws = await page();
    ws.say({ t: "set", k: "theme", v: "fire" });
    await sleep(700);
    assert.equal(a.pages[0].items[1].icon, "custom:tvtp-fire-keyboard.png");
    assert.deepEqual(a.pages[1].items, [{ type: "text", text: "Hi" }], "untouched");
    s.close();
  }));

test("TV Buttons work without a page open, also when the TV dropped the link meanwhile, and don't repeat what shouldn't", () =>
  withApp({}, async ({ tv }) => {
    const s = await uc();
    await s.subscribe();
    assert.equal(await s.press("HOME"), 200);
    assert.deepEqual(await tv.take(700), [{ type: "button", name: "HOME" }]);
    tv.main.terminate();
    await sleep(100);
    for (const c of ["BACK", "CLICK", "SCROLL_DOWN", "FAST_FORWARD"]) {
      await s.press(c);
      await sleep(400);
    }
    assert.deepEqual(
      (await tv.take()).map((m) => m.name || m.type),
      ["BACK", "click", "scroll", "FASTFORWARD"],
    );
    await s.press("UP", { repeat: 3 });
    await s.press("HOME", { repeat: 3 });
    assert.deepEqual(await tv.take(), [{ type: "button", name: "UP" }]);
    assert.notEqual(await s.press("constructor"), 200);
    s.close();
  }));

test("a link that died silently is noticed before a button is sent into it", () =>
  withApp({}, async ({ tv }) => {
    const s = await uc();
    await s.subscribe();
    await s.press("HOME");
    await tv.take(700);
    tv.main._socket.pause(); // unplugged: nothing comes back, nothing is closed
    tv.pointer._socket.pause();
    await sleep(4300);
    await s.press("BACK");
    assert.deepEqual(await tv.take(1500), [{ type: "button", name: "BACK" }]);
    assert.equal(tv.open, 2);
    s.close();
  }));

test("a button for the page goes to it once; without a page it opens one", () =>
  withApp({ cfg: { tv_ip: "127.0.0.1", client_key: "tv-key", api_key: "k", core_host: "127.0.0.1" } }, async (app) => {
    const s = await uc();
    await s.subscribe();
    await s.press("KEYBOARD");
    await sleep(200);
    assert.equal(app.remote.opened, 1);
    const ws = await page();
    assert.deepEqual(
      ws.got.filter((m) => m.t === "btn").map((m) => m.n),
      ["KEYBOARD"],
    );
    ws.got.length = 0;
    await s.press("INPUTS");
    await sleep(100);
    ws.say({ t: "take", id: ws.got.find((m) => m.t === "offer").id });
    await sleep(800);
    assert.equal(ws.got.filter((m) => m.t === "btn").length, 1);
    assert.equal(app.remote.opened, 1);
    s.close();
  }));

test("apps, inputs and typing, and what the log says about them", () =>
  withApp({}, async ({ tv }) => {
    const s = await uc();
    await s.subscribe();
    const ws = await page();
    await sleep(200);
    const l = ws.got.filter((m) => m.t === "tv").pop();
    assert.deepEqual(l.apps[0], { id: "youtube.leanback.v4", name: "YouTube" });
    assert.deepEqual(l.inputs, [
      { id: "HDMI_1", name: "Player" },
      { id: "HDMI_2", name: "HDMI_2" },
    ]);
    ws.say({ t: "launch", id: "netflix" });
    ws.say({ t: "launch", id: "not.on.the.tv" });
    ws.say({ t: "input", id: "HDMI_2" });
    ws.say({ t: "type", s: "h\u00e9" });
    ws.say({ t: "del", n: 2 });
    ws.say({ t: "enter" });
    await sleep(200);
    assert.deepEqual(tv.calls, [
      ["launch", { id: "netflix" }],
      ["switchInput", { inputId: "HDMI_2" }],
      ["insertText", { text: "h\u00e9", replace: false }],
      ["deleteCharacters", { count: 2 }],
      ["sendEnterKey", {}],
    ]);
    tv.field({ focus: true, hiddenText: true });
    await sleep(100);
    assert.deepEqual(ws.got.filter((m) => m.t === "text").pop(), { t: "text", on: true, hidden: true });
    tv.text = false;
    ws.say({ t: "type", s: "x" });
    await sleep(150);
    assert.ok(ws.got.some((m) => m.t === "nofield"));
    ws.say({ t: "log", s: "keyboard open via a test" });
    await sleep(4600);
    const said = await s.log();
    for (const w of [
      "typing: insertText taken, deleteCharacters taken, sendEnterKey taken",
      "refused insertText (no field), app in front: youtube",
      "opened app netflix",
      "went to input HDMI_2",
      "keyboard open via a test, app in front: youtube",
    ])
      assert.ok(said.includes(w), w + " in " + said);
    assert.ok(!said.includes("h\u00e9"), "what was typed isn't logged");
    s.close();
  }));

test("typing finds the way the TV answers to, in order and nothing twice", () =>
  withApp({}, async ({ tv }) => {
    const ws = await page();
    await sleep(200);
    tv.deaf = (p) => "replace" in p; // this one only takes the text alone
    for (const c of "abc") ws.say({ t: "type", s: c });
    ws.say({ t: "del", n: 1 });
    ws.say({ t: "type", s: "d" });
    await sleep(2200);
    assert.deepEqual(tv.calls.splice(0), [
      ["insertText", { text: "a" }],
      ["insertText", { text: "bc" }],
      ["deleteCharacters", { count: 1 }],
      ["insertText", { text: "d" }],
    ]);
    ws.say({ t: "type", s: "e" });
    await sleep(150);
    assert.equal(tv.calls.length, 1, "kept: at once from now on");
    ws.close();
  }));
test("typing over a connection of its own, and a TV that never answers", () =>
  withApp({}, async ({ tv }) => {
    const ws = await page();
    await sleep(200);
    const first = tv.main;
    tv.deaf = (p, on) => on === first;
    ws.say({ t: "type", s: "a" });
    await sleep(5400);
    assert.deepEqual(tv.calls.splice(0), [["insertText", { text: "a", replace: false }]]);
    assert.ok(!ws.got.some((m) => m.t === "nofield"));
    tv.deaf = () => true;
    ws.say({ t: "type", s: "b" });
    await sleep(5400);
    assert.ok(
      ws.got.some((m) => m.t === "nofield"),
      "the page is told",
    );
    ws.close();
  }));
test("the TV ends the word about text fields: asked again", () =>
  withApp({}, async ({ tv }) => {
    const ws = await page();
    await sleep(200);
    tv.unsubscribe();
    await sleep(5400);
    assert.equal(tv.subscribed, 2);
    tv.field({ focus: true });
    await sleep(100);
    assert.equal(ws.got.filter((m) => m.t === "text").pop().on, true);
    ws.close();
  }));
test("an older page of ours gets the slim row and keeps its buttons; other layouts stay", () => {
  const r = remote(),
    a = r.activities.a1,
    web = {
      type: "webview",
      webview: { webview_id: "tv_trackpad.main.trackpad" },
      location: { x: 0, y: 0 },
      size: { width: 4, height: 5 },
    },
    b = (x, y) => ({ type: "text", text: "B" + x, location: { x, y }, size: { width: 1, height: 1 } });
  a.pages = [{ page_id: "p1", name: "Pad", grid: { width: 4, height: 6 }, items: [web, b(0, 5), b(3, 5)] }];
  return withApp({ remote: r }, async (app) => {
    const s = await uc();
    await s.begin({ tv_ip: "", pin: "1234" });
    let q = await s.answer({ activity: "a1", buttons: "no" });
    assert.match(q.fields.next.value.en, /slimmer bottom row, with your own buttons/);
    assert.deepEqual(
      a.pages[0].items.map((i) => [i.text, i.location.y, i.size.height]),
      [
        [undefined, 0, 11],
        ["B0", 11, 1],
        ["B3", 11, 1],
      ],
    );
    assert.equal(a.pages[0].grid.height, 12);
    a.pages[0] = {
      page_id: "p1",
      name: "Pad",
      grid: { width: 4, height: 6 },
      items: [{ ...web, size: { width: 4, height: 4 } }, b(0, 4), b(0, 5)],
    };
    const before = JSON.stringify(a.pages);
    q = await s.begin({ tv_ip: "" });
    q = await s.answer({ activity: "a1", buttons: "no" });
    assert.match(q.fields.next.value.en, /has the trackpad already/);
    assert.equal(JSON.stringify(a.pages), before);
    s.close();
  });
});

"use strict";
// Drives the real page in Chrome, with a mouse for a finger.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { sleep, withApp, page, total, COOKIE, PAGE } = require("./helpers");

const withPage = (fn) =>
  withApp({}, async (app) => {
    const browser = await chromium.launch(
      process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : { channel: "chrome" },
    );
    try {
      const ctx = await browser.newContext({ viewport: { width: 480, height: 740 } });
      await ctx.addCookies([{ name: "tpk", value: COOKIE, domain: "127.0.0.1", path: "/" }]);
      const p = await ctx.newPage(),
        errors = [];
      p.on("pageerror", (e) => errors.push(String(e)));
      await p.goto(`http://127.0.0.1:${PAGE}/`);
      await sleep(400);
      const at = async () => {
        const b = await p.locator("#pad").boundingBox();
        return [b.x + b.width / 2, b.y + b.height / 2];
      };
      p.slide = async (dx, dy, { steps = 15, every = 15, before = 0, after = 0 } = {}) => {
        const [x, y] = await at();
        await p.mouse.move(x, y);
        await p.mouse.down();
        await sleep(before);
        for (let i = 1; i <= steps; i++) {
          await p.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
          await sleep(every);
        }
        await sleep(after);
        await p.mouse.up();
      };
      p.mode = (m) => p.click(`#modes button[data-m=${m}]`);
      await fn(p, app.tv);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
const names = (got) => got.map((m) => m.name || m.type);
const noAim = async () => {
  const ws = await page();
  ws.say({ t: "set", k: "aim", v: "off" });
  await sleep(100);
  ws.close();
};

test("slide moves the pointer, tap clicks", () =>
  withPage(async (p, tv) => {
    await p.slide(100, -50);
    let got = await tv.take();
    assert.ok(total(got, "x") > 100 && total(got, "y") < -50, JSON.stringify(got));
    assert.ok(got.every((m) => m.type === "move"));
    await p.slide(0, 0, { steps: 1 });
    got = await tv.take();
    assert.deepEqual(names(got), ["click"]);
  }));

test("a tap clicks where the pointer was, though the finger rolls", () =>
  withPage(async (p, tv) => {
    await p.slide(3, 3, { steps: 3, every: 10 });
    assert.deepEqual(names(await tv.take()), ["click"], "a quick tap doesn't move it at all");
    await p.slide(6, 7, { steps: 6, every: 25 });
    const got = await tv.take();
    assert.equal(got[got.length - 1].type, "click", JSON.stringify(got));
    assert.deepEqual([total(got, "x"), total(got, "y")], [0, 0], JSON.stringify(got));
  }));

test("a trembling finger still taps", () =>
  withPage(async (p, tv) => {
    const b = await p.locator("#pad").boundingBox();
    await p.mouse.move(b.x + 100, b.y + 100);
    await p.mouse.down();
    for (let i = 0; i < 8; i++) await p.mouse.move(b.x + 100 + (i % 2 ? 3 : -3), b.y + 100); // 45 px of trembling, never far
    await p.mouse.up();
    const got = await tv.take();
    assert.equal(names(got).filter((n) => n === "click").length, 1, JSON.stringify(got));
    assert.equal(total(got, "x"), 0);
  }));

test("a slow finger moves the pointer less; how much, and the speed, are behind the Pointer button", () =>
  withPage(async (p, tv) => {
    const slow = async () => {
        await p.slide(40, 0, { steps: 40, every: 25, before: 150, after: 300 });
        return total(await tv.take(), "x") / 40;
      },
      fast = async () => {
        await p.slide(240, 0, { steps: 15, every: 12, before: 150, after: 300 });
        return total(await tv.take(), "x") / 240;
      },
      choose = async (what) => {
        await p.mode("pointer");
        assert.ok(await p.isVisible("#tune"));
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/tune.png" });
        await p.click(`#tune button:text-is("${what}")`);
        assert.ok(await p.isVisible(`#tune button.on:text-is("${what}")`));
      };
    const f = await fast(),
      normal = await slow();
    await choose("Light");
    const light = await slow();
    assert.ok(!(await p.isVisible("#tune")), "a touch on the pad puts it away");
    await choose("Off");
    const off = await slow();
    assert.ok(normal < light && light < off, [normal, light, off].join(" "));
    assert.ok(off > 1.5 && off < 1.8 && normal < 0.9, [normal, off].join(" "));
    await choose("1");
    const one = await fast();
    assert.ok(one < f * 0.75, one + " and " + f);
  }));

test("swipe: arrows, tap is OK, two taps Back, resting Menu", () =>
  withPage(async (p, tv) => {
    await p.mode("swipe");
    await p.slide(-60, 5, { steps: 6 });
    assert.deepEqual(names(await tv.take()), ["LEFT"]);
    await p.slide(0, 0, { steps: 1 });
    assert.deepEqual(names(await tv.take(500)), ["ENTER"]);
    await p.slide(0, 0, { steps: 1 });
    await p.slide(0, 0, { steps: 1 });
    assert.deepEqual(names(await tv.take(500)), ["BACK"]);
    await p.slide(15, 0, { steps: 5, after: 650 });
    assert.deepEqual(names(await tv.take(500)), ["MENU"], "though the finger rolled");
  }));

test("scrolling: the strip, and circles", () =>
  withPage(async (p, tv) => {
    const s = await p.locator("#strip").boundingBox();
    await p.mouse.move(s.x + 20, s.y + 300);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(s.x + 20, s.y + 300 - i * 10);
    await p.mouse.up();
    let got = await tv.take();
    const sum = got.reduce((a, m) => a + Number(m.dy), 0);
    assert.ok(got.every((m) => m.type === "scroll") && sum > 50 && sum < 65, JSON.stringify(got));
    await p.mode("circle");
    const b = await p.locator("#pad").boundingBox(),
      at = (a) => [b.x + b.width / 2 + 90 * Math.cos(a), b.y + b.height / 2 + 90 * Math.sin(a)];
    await p.mouse.move(...at(0));
    await p.mouse.down();
    for (let i = 1; i <= 24; i++) {
      await p.mouse.move(...at((i / 24) * 2 * Math.PI));
      await sleep(15);
    }
    await p.mouse.up();
    got = await tv.take();
    assert.ok(got.length && got.every((m) => m.type === "scroll" && Number(m.dy) < 0), "clockwise is down: " + JSON.stringify(got));
  }));

test("the buttons under the pad, the remote's own, and holding CH", () =>
  withPage(async (p, tv) => {
    for (const b of ["BACK", "HOME", "ENTER", "MENU"]) await p.click(`button[data-b=${b}]`);
    assert.deepEqual(names(await tv.take()), ["BACK", "HOME", "ENTER", "MENU"]);
    await p.keyboard.press("ArrowUp");
    await p.keyboard.press("Enter");
    assert.deepEqual(names(await tv.take()), ["UP", "ENTER"]);
    const key = (type, k) => p.evaluate(([t, x]) => dispatchEvent(new KeyboardEvent(t, { key: x, cancelable: true })), [type, k]);
    await key("keydown", "ChannelUp");
    await key("keyup", "ChannelUp");
    assert.deepEqual(names(await tv.take()), ["scroll"]);
    await key("keydown", "ChannelDown");
    await p.slide(0, -60, { steps: 6 });
    await key("keyup", "ChannelDown");
    const got = await tv.take();
    assert.ok(got.length && got.every((m) => m.type === "scroll" && Number(m.dy) > 0), JSON.stringify(got));
  }));

test("a jump of the touchscreen isn't movement", () =>
  withPage(async (p, tv) => {
    await noAim();
    const b = await p.locator("#pad").boundingBox();
    await p.mouse.move(b.x + 60, b.y + 100);
    await p.mouse.down();
    await sleep(150);
    await p.mouse.move(b.x + 260, b.y + 100);
    await sleep(300);
    await p.mouse.up();
    assert.equal(total(await tv.take(), "x"), 0);
  }));

test("not connected turns red, and everything fits", () =>
  withPage(async (p, tv) => {
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/pad.png" });
    for (const h of [480, 740, 850]) {
      await p.setViewportSize({ width: 480, height: h });
      assert.ok(
        await p.evaluate(() => {
          const a = document.getElementById("stxt").getBoundingClientRect(),
            m = document.getElementById("modes").getBoundingClientRect();
          return a.right <= m.left && m.right <= innerWidth && document.body.scrollHeight <= innerHeight;
        }),
        "at " + h,
      );
    }
    // the longest things the status line can say
    for (const s of ["prompt", "error: not paired", "error: x"]) {
      tv.pointer.terminate();
      const ok = await p.evaluate((x) => {
        const t = document.getElementById("stxt");
        t.textContent =
          { prompt: "Allow the connection on the TV", "error: x": "TV not reachable – is it on?" }[x] ||
          "Run the integration's setup first";
        return t.getBoundingClientRect().right <= document.getElementById("modes").getBoundingClientRect().left && t.offsetHeight <= 34;
      }, s);
      assert.ok(ok, s);
    }
    tv.stop();
    await sleep(1200);
    assert.ok(await p.evaluate(() => document.body.classList.contains("offline")));
  }));

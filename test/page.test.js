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
      const ctx = await browser.newContext({ viewport: { width: 480, height: 660 } });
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
      // holds a button until what is behind it shows
      p.held = async (sel) => {
        const b = await p.locator(sel).boundingBox();
        await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await p.mouse.down();
        await sleep(420);
        await p.mouse.up();
        await sleep(50);
      };
      // taps a key of the sideways keyboard by its label
      p.type = async (...labels) => {
        for (const l of labels) {
          const r = await p.evaluate((x) => {
            const k = [...document.querySelectorAll("#side div")].find(
                (d) => (d.textContent || (d.innerHTML.includes("M20 5v7") ? "enter" : "back")).toLowerCase() === x.toLowerCase(),
              ),
              q = k.getBoundingClientRect();
            return [q.x + q.width / 2, q.y + q.height / 2];
          }, l);
          await p.mouse.click(...r);
          await sleep(60);
        }
      };
      p.mode = (m) => p.click(`#top button[data-m=${m}]`);
      await fn(p, app.tv);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
const names = (got) => got.map((m) => m.name || m.type);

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
    const setting = await page();
    setting.say({ t: "set", k: "aim", v: "normal" });
    await sleep(100);
    setting.close();
    const slow = async () => {
        await p.slide(40, 0, { steps: 40, every: 25, before: 150, after: 300 });
        return total(await tv.take(), "x") / 40;
      },
      fast = async () => {
        await p.slide(240, 0, { steps: 15, every: 12, before: 150, after: 300 });
        return total(await tv.take(), "x") / 240;
      },
      choose = async (what) => {
        await p.held("#top button[data-m=pointer]");
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/tune.png" });
        await p.click(`#more button:text-is("${what}")`);
        await sleep(150);
      };
    const f = await fast(),
      normal = await slow();
    await choose("Aim light");
    const light = await slow();
    await choose("Aim off");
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
    const tap = (g) => p.click(`#buttons button[data-g=${g}]`);
    for (const g of ["KEYS", "APPS", "INPUTS", "MEDIA", "MEDIA"]) await tap(g);
    assert.deepEqual(names(await tv.take()), ["BACK", "HOME", "MENU", "PAUSE", "PLAY"]);
    await p.held("#buttons button[data-g=APPS]");
    await p.click('#more button:text-is("Netflix")');
    await p.held("#buttons button[data-g=INPUTS]");
    await p.click('#more button:text-is("Player")');
    await p.held("#buttons button[data-g=MEDIA]");
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/more.png" });
    await p.click('#more button:text-is("Volume +")');
    await p.click('#more button:text-is("Volume +")');
    assert.deepEqual(names(await tv.take()), ["VOLUMEUP", "VOLUMEUP"], "stays open");
    assert.deepEqual(
      tv.calls.map((c) => c[0]),
      ["launch", "switchInput"],
    );
    await p.mouse.click(200, 150);
    assert.deepEqual(await tv.take(), [], "a touch beside it only closes it");
    assert.ok(!(await p.isVisible("#more")));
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
    const b = await p.locator("#pad").boundingBox();
    await p.mouse.move(b.x + 60, b.y + 100);
    await p.mouse.down();
    await sleep(150);
    await p.mouse.move(b.x + 260, b.y + 100);
    await sleep(300);
    await p.mouse.up();
    assert.equal(total(await tv.take(), "x"), 0);
  }));

test("typing sideways goes to the TV", () =>
  withPage(async (p, tv) => {
    tv.field({ focus: true });
    await sleep(150);
    assert.ok(await p.evaluate(() => document.body.classList.contains("text")));
    assert.ok(!(await p.isVisible("#side")), "doesn't open by itself unless wanted");
    await p.click("#typeBtn");
    await p.type("Shift", "h", "i", "back", "&123", "!", "abc", ".com");
    await p.type("Shift");
    await p.type("Shift"); // twice quickly: it stays
    await p.type("A", "B", "Shift");
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/keyboard.png" });
    await p.type("enter");
    await sleep(150);
    assert.deepEqual(
      tv.calls.map(([n, v]) => (n === "insertText" ? v.text : n)),
      ["H", "i", "deleteCharacters", "!", ".com", "A", "B", "sendEnterKey"],
    );
    tv.field({ focus: false });
    await sleep(150);
    assert.match(await p.innerText("#side .txt"), /No text field on the TV/);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/nofield.png" });
    tv.field({ focus: true });
    await sleep(150);
    await p.type("y");
    assert.match(await p.innerText("#side .txt"), /^y/);
    tv.text = false;
    await p.type("x");
    await sleep(150);
    assert.match(await p.innerText("#side .txt"), /select a text field first/);
    await p.type("Close");
    assert.ok(!(await p.isVisible("#side")));
    assert.deepEqual(await tv.take(), [], "nothing got through to the pad");
  }));

test("the keyboard comes and goes by itself if wanted", () =>
  withPage(async (p, tv) => {
    const ws = await page();
    ws.say({ t: "set", k: "kbpop", v: "on" });
    await sleep(100);
    tv.field({ focus: true });
    await sleep(150);
    assert.ok(await p.isVisible("#side"));
    tv.field({ focus: false });
    await sleep(150);
    assert.ok(!(await p.isVisible("#side")));
    tv.field({ focus: true });
    await sleep(150);
    await p.type("a");
    tv.field({ focus: false });
    await sleep(150);
    assert.ok(await p.isVisible("#side"), "in use: it stays");
    ws.close();
  }));

test("settings: every row works, in every theme, and fits the page", () =>
  withPage(async (p) => {
    for (const theme of ["Fire", "Miami", "Terminal", "Classic"]) {
      await p.held("#typeBtn");
      await p.click('#more button:text-is("Settings")');
      await p.click(`#settings button:text-is("${theme}")`);
      await sleep(200);
      assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), theme.toLowerCase());
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/settings-${theme.toLowerCase()}.png` });
      const over = await p.evaluate(() => {
        const s = document.getElementById("settings");
        return [s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight];
      });
      assert.ok(over[0] <= 0 && over[1] <= 0, theme + " " + over);
      await p.click('#settings button:text-is("Done")');
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/pad-${theme.toLowerCase()}.png` });
    }
    await p.held("#typeBtn");
    await p.click('#more button:text-is("Settings")');
    await p.click('#settings button:text-is("Left")');
    await sleep(150);
    assert.ok(await p.evaluate(() => document.getElementById("strip").getBoundingClientRect().left < 50));
  }));

test("scrolling glides on after a flick if wanted, and a touch ends it without a click", () =>
  withPage(async (p, tv) => {
    const ws = await page();
    ws.say({ t: "set", k: "glide", v: "on" });
    ws.say({ t: "set", k: "scroll", v: "reversed" });
    await sleep(100);
    const s = await p.locator("#strip").boundingBox();
    await p.mouse.move(s.x + 20, s.y + 300);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await p.mouse.move(s.x + 20, s.y + 300 - i * 20);
      await sleep(12);
    }
    await p.mouse.up();
    await tv.take(60);
    const got = await tv.take(200);
    assert.ok(got.length > 2 && got.every((m) => m.type === "scroll" && Number(m.dy) < 0), JSON.stringify(got));
    await p.slide(0, 0, { steps: 1 });
    await tv.take(60);
    assert.deepEqual(await tv.take(300), []);
    ws.close();
  }));

test("not connected turns red and says why, and everything fits", () =>
  withPage(async (p, tv) => {
    assert.ok(!(await p.isVisible("#status")));
    tv.stop();
    await sleep(1500);
    assert.ok(await p.evaluate(() => document.body.classList.contains("offline")));
    assert.ok(await p.isVisible("#status"));
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/offline.png" });
    for (const h of [420, 660, 850]) {
      await p.setViewportSize({ width: 480, height: h });
      for (const t of ["Allow the connection on the TV", "Run the integration's setup first", "TV not reachable \u2013 is it on?"])
        assert.ok(
          await p.evaluate((x) => {
            const e = document.getElementById("stxt");
            e.textContent = x;
            return e.scrollWidth <= e.clientWidth + 1 && document.body.scrollHeight <= innerHeight;
          }, t),
          t + " at " + h,
        );
    }
  }));
const far = (got, k) => got.reduce((n, m) => n + Number(m[k] || 0), 0);
test("fast strokes count in full, in steps the TV takes", () =>
  withPage(async (p, tv) => {
    await p.slide(30, 0, { steps: 6 });
    await tv.take();
    await p.slide(300, 0, { steps: 5, every: 25 });
    const got = await tv.take(),
      want = 5 * 60 * 1.6 * (1 + 40 * 0.045);
    assert.ok(Math.abs(far(got, "dx") - want) < 5, `${far(got, "dx")} instead of ${want}`);
    assert.ok(
      got.every((m) => Math.abs(m.dx) <= 127),
      JSON.stringify(got),
    );
  }));
test("Circle: smooth, a slow or wobbling finger too, and turning round doesn't jump", () =>
  withPage(async (p, tv) => {
    await p.mode("circle");
    const b = await p.locator("#pad").boundingBox();
    // turns = rounds, more than 0 is clockwise. The positions are whole pixels, and wobble moves each one a bit.
    const circle = async (...parts) => {
      let a = 0,
        down = false;
      for (const { turns, r = 80, step = 6, wobble = 0 } of parts) {
        const n = Math.round((Math.abs(turns) * 2 * Math.PI * r) / step);
        for (let i = 0; i <= n; i++) {
          const at = a + (turns * 2 * Math.PI * i) / n,
            R = r + wobble * [1, -1, 0, 1, 0, -1, -1][i % 7];
          await p.mouse.move(Math.round(b.x + b.width / 2 + Math.cos(at) * R), Math.round(b.y + b.height / 2 + Math.sin(at) * R));
          if (!down) await p.mouse.down();
          down = true;
          await sleep(12);
        }
        a += turns * 2 * Math.PI;
      }
      await p.mouse.up();
      return tv.take();
    };
    const ROUND = 14 * 40, // a round is 14 notches
      near = (got, want, why) => assert.ok(Math.abs(far(got, "dy") - want) < 80, `${why}: ${far(got, "dy")} instead of ${want}`);
    let got = await circle({ turns: 1 });
    assert.ok(got.length > 20 && got.every((m) => m.type === "scroll" && m.dy < 0 && m.dy > -40), "small steps: " + JSON.stringify(got));
    near(got, -ROUND, "clockwise is down");
    got = await circle({ turns: -1, wobble: 1 });
    near(got, ROUND, "a wobbling finger");
    assert.ok(
      far(
        got.filter((m) => m.dy < 0),
        "dy",
      ) >
        -ROUND / 50,
      "doesn't shake",
    );
    got = await circle({ turns: 0.5, r: 50, step: 1.2 });
    near(got, -ROUND / 2, "a slow finger");
    assert.ok(got.length > 15, "in small steps too: " + got.length);
    near(await circle({ turns: 0.5 }, { turns: -0.5 }), 0, "turning round");
  }));

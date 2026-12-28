"use strict";
// The setup in the web configurator: the TV, and if the PIN is given, a page built into one of the activities.
const uc = require("@unfoldedcircle/integration-api");
const config = require("./config");
const { cfg } = config;
const tv = require("./tv");
const { core, findCoreHost, createApiKey } = require("./remote-api");
const { activities, nameOf, pageJob } = require("./pages");
const { LOG, evlog } = require("./log");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let paired = () => {}; // set by the driver: offer the entities
// The first screen is fixed in driver.json. What can go wrong with the PIN is asked again instead of ending the setup.
const text = (en) => ({ label: { value: { en } } });
const list = (value, items) => ({ dropdown: { value, items: items.map(([id, en]) => ({ id, label: { en } })) } });
let step = null;

async function begin(v) {
  step = null;
  const ip = String(v.tv_ip || "").trim(),
    pin = String(v.pin || "").trim();
  if (ip) await pair(ip);
  else if (!cfg.client_key) return new uc.SetupError("OTHER");
  paired();
  if (pin) return usePin(pin);
  if (cfg.api_key && (await keyWorks())) return askPage();
  return lastScreen("");
}
async function pair(ip) {
  LOG("pairing with the TV");
  const { ws, key } = await tv.pair(ip, ip === cfg.tv_ip ? cfg.client_key : "", () => LOG("waiting for the user to accept on the TV"));
  // only a TV that really answered replaces the one that was set up before
  cfg.tv_ip = ip;
  cfg.client_key = key;
  config.save();
  tv.adopt(ws);
  evlog("setup: paired with the TV");
  if (tv.wanted()) tv.ensure().catch(() => {});
}
function askPin(why) {
  step = "pin";
  return new uc.RequestUserInput({ en: "Web configurator PIN" }, [
    { id: "info", label: { en: "To build the page" }, field: text(why + " Leave it empty to build the page yourself.") },
    { id: "pin", label: { en: "Web configurator PIN" }, field: { password: { value: "" } } },
  ]);
}
async function usePin(pin) {
  if (!pin) return lastScreen("");
  const found = await findCoreHost(pin);
  if (!found.host) evlog("setup:", found.refused ? "the PIN was refused" : "the remote's API didn't answer");
  if (!found.host)
    return askPin(
      found.refused ? "The remote didn't accept that PIN. It's the one you sign in here with." : "The remote's API didn't answer.",
    );
  cfg.core_host = found.host;
  cfg.api_key = await createApiKey(pin);
  config.save();
  // A new key may need approving on the remote first: wait up to 90 s for it to work.
  for (let i = 0; !(await keyWorks()); i++) {
    if (i === 44) return new uc.SetupError("AUTHORIZATION_ERROR");
    await sleep(2000);
  }
  return askPage();
}
async function keyWorks() {
  try {
    const r = await core("GET", "/activities?limit=1");
    return r.status !== 401 && r.status !== 403;
  } catch (_) {
    return false;
  }
}
// Offers to build the page. Skipped when the remote has no activity to put it in.
async function askPage() {
  let acts = [];
  try {
    acts = await activities();
  } catch (_) {}
  if (!acts.length) return lastScreen("");
  step = "page";
  return new uc.RequestUserInput({ en: "Trackpad page" }, [
    {
      id: "info",
      label: { en: "A ready-made page" },
      field: text(
        "The integration can add a page to one of your activities: the trackpad, and four buttons under it for the keyboard, inputs, quick settings and mute. " +
          "It becomes the first page, and the activity gets the entities it needs. Nothing else on your pages changes.",
      ),
    },
    {
      id: "activity",
      label: { en: "Add the page to" },
      field: list("none", [["none", "No activity: I'll build it myself"], ...acts.map((a) => [a.entity_id, nameOf(a.name, a.entity_id)])]),
    },
    {
      id: "buttons",
      label: {
        en: "Buttons that do nothing in that activity: let them work the TV (HOME, BACK, arrows, OK, scrolling with CH, volume, play)",
      },
      field: list("yes", [
        ["yes", "Yes. Buttons that already do something stay as they are"],
        ["no", "No, leave my buttons"],
      ]),
    },
  ]);
}
async function pageChosen(v) {
  if (typeof v.activity !== "string" || v.activity === "none") return lastScreen("");
  cfg.page_job = { activity: v.activity, buttons: v.buttons === "yes" };
  config.save();
  return lastScreen((await pageJob()) || "Your page is added as soon as this setup is finished. Open the activity to see it.");
}
function lastScreen(page) {
  step = null;
  return new uc.RequestUserInput({ en: "Almost done" }, [
    {
      id: "next",
      label: { en: "What to do next" },
      field: text(
        page ||
          "1. Add the entities TV Trackpad and TV Buttons on the next screen.\n2. Put a web view widget of TV Trackpad on a page of your activity, 4 wide and as tall as you like.\n" +
            "3. The README shows a good layout. Or run this setup again with the PIN, and let it build the page.",
      ),
    },
  ]);
}
function finish() {
  if (cfg.page_job) setTimeout(pageJob, 1500).unref();
  return new uc.SetupComplete();
}
const ANSWERS = { pin: (v) => usePin(String(v.pin || "").trim()), page: pageChosen };
async function setupHandler(msg) {
  try {
    if (msg instanceof uc.DriverSetupRequest) return await begin(msg.setupData || {});
    if (msg instanceof uc.UserDataResponse) return await (ANSWERS[step] || finish)(msg.inputValues || {});
    step = null;
    return new uc.SetupError();
  } catch (e) {
    evlog("setup failed:", e.message);
    return new uc.SetupError(
      /timeout/i.test(e.message) ? "TIMEOUT" : /PIN|key/i.test(e.message) ? "AUTHORIZATION_ERROR" : "CONNECTION_REFUSED",
    );
  }
}
module.exports = { setupHandler, whenPaired: (fn) => (paired = fn) };

"use strict";
// LG TV Trackpad - Unfolded Circle custom integration
// Start-up, the entities and the setup. The page (page.js) sends what the finger does, tv.js passes it on to the TV.
const path = require("path");
const uc = require("@unfoldedcircle/integration-api");
const config = require("./config");
const { cfg } = config;
const log = require("./log");
const { LOG, evlog } = log;
const tv = require("./tv");
const page = require("./page");

const driver = new uc.IntegrationAPI();
config.load(() => driver.getConfigDirPath());
log.loadLog();
log.onLine((text) => {
  try {
    driver.updateEntityAttributes("tv_trackpad_log", { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: text });
  } catch (_) {}
});

// One slip in a corner must not end everything: it is logged, and the integration carries on.
for (const what of ["uncaughtException", "unhandledRejection"])
  process.on(what, (e) => {
    // without its port the page can't work: then a restart by the remote is better than going on
    if (e && e.code === "EADDRINUSE") {
      LOG(e.message);
      process.exit(1);
    }
    try {
      evlog(
        "error:",
        String((e && e.stack) || e)
          .split("\n")
          .slice(0, 2)
          .join(" ")
          .slice(0, 300),
      );
    } catch (_) {}
  });
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    log.saveLog();
    process.exit(0);
  });

function logEntity() {
  return new uc.Sensor(
    "tv_trackpad_log",
    { en: "TV Trackpad log" },
    {
      deviceClass: uc.SensorDeviceClasses.Custom,
      attributes: { [uc.SensorAttributes.State]: "ON", [uc.SensorAttributes.Value]: log.evText() },
    },
  );
}
function webviewEntity() {
  return new uc.Webview(
    "trackpad",
    { en: "TV Trackpad" },
    {
      icon: "uc:mouse",
      attributes: { state: "ON" },
      options: {
        url: page.URL,
        cookies: [{ name: "tpk", value: cfg.page_token, http_only: true, path: "/" }],
        background_color: "#0B0D12",
        zoom: 100,
        show_navigation: false,
        buttons: {
          DPAD_UP: { action: "key", key: "ArrowUp" },
          DPAD_DOWN: { action: "key", key: "ArrowDown" },
          DPAD_LEFT: { action: "key", key: "ArrowLeft" },
          DPAD_RIGHT: { action: "key", key: "ArrowRight" },
          DPAD_MIDDLE: { action: "key", key: "Enter" },
          CHANNEL_UP: { action: "key", key: "ChannelUp" }, // hold CH+ / CH− and slide to scroll
          CHANNEL_DOWN: { action: "key", key: "ChannelDown" },
          // the volume keys keep doing what the activity gives them (by default they would zoom the page)
          VOLUME_UP: { action: "pass" },
          VOLUME_DOWN: { action: "pass" },
          MUTE: { action: "pass" },
          // BACK is left alone so it still closes the full-screen view.
        },
      },
    },
  );
}

function offerEntities() {
  driver.clearAvailableEntities();
  driver.addAvailableEntity(webviewEntity());
  driver.addAvailableEntity(logEntity());
}

async function setupHandler(msg) {
  if (msg instanceof uc.DriverSetupRequest) {
    const ip = (msg.setupData.tv_ip || "").trim();
    if (!ip) return new uc.SetupError("OTHER");
    try {
      LOG("pairing with", ip);
      const { ws, key } = await tv.pair(ip, ip === cfg.tv_ip ? cfg.client_key : "", () => LOG("waiting for the user to accept on the TV"));
      // only a TV that really answered replaces the one that was set up before
      cfg.tv_ip = ip;
      cfg.client_key = key;
      config.save();
      tv.adopt(ws);
      if (tv.wanted()) tv.ensure().catch(() => {});
      offerEntities();
      return new uc.SetupComplete();
    } catch (e) {
      LOG("pairing failed:", e.message);
      return new uc.SetupError(/timeout/i.test(e.message) ? "TIMEOUT" : "CONNECTION_REFUSED");
    }
  }
  return new uc.SetupComplete();
}

driver.init(path.join(__dirname, "driver.json"), setupHandler);
if (cfg.client_key) offerEntities();
driver.on(uc.Events.Connect, () => driver.setDeviceState(uc.DeviceStates.Connected));
driver.on(uc.Events.Disconnect, () => driver.setDeviceState(uc.DeviceStates.Disconnected));
evlog("started", require("./driver.json").version);
setInterval(() => tv.beat(), tv.BEAT_MS);
page.start();

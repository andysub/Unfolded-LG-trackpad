"use strict";
const fs = require("fs");
const path = require("path");
const config = require("./config");

const LOG = (...a) => console.log(new Date().toISOString(), "[trackpad]", ...a);

// A log kept by the integration: pointer connection opens and closes (with the TV's close code), page
// connections and moves per 10 s, to find out why the TV pointer jumps back to the centre (the TV
// re-centres it for every new pointer session). The "TV Trackpad log" sensor shows the newest 30
// events plus the last 3 movement lines, which would push everything else out. The last 300 lines are
// kept in tv_trackpad_log.json, so the log survives restarts.
const EV_SHOWN = 30,
  MOVES_SHOWN = 3,
  EV_KEPT = 300;
const evLines = [],
  moveLines = [],
  evAll = [];
let movesSent = 0,
  sumX = 0,
  sumY = 0,
  absX = 0,
  evSeq = 0,
  logTimer = null,
  shown = () => {};
const evText = () =>
  [...evLines, ...moveLines]
    .sort((a, b) => b.n - a.n)
    .map((l) => l.s)
    .join(" | ")
    .slice(0, 4000) || "-";
const pad2 = (n) => String(n).padStart(2, "0");
function evlog(...a) {
  const d = new Date(),
    s = d.toTimeString().slice(0, 8) + " " + a.join(" ");
  const moves = a[0] === "moves/10s:",
    list = moves ? moveLines : evLines;
  list.unshift({ s, n: ++evSeq });
  list.length = Math.min(list.length, moves ? MOVES_SHOWN : EV_SHOWN);
  evAll.unshift(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${s}`);
  evAll.length = Math.min(evAll.length, EV_KEPT);
  if (!logTimer) logTimer = setTimeout(saveLog, 30000);
  LOG("ev", a.join(" "));
  shown(evText());
}
const logFile = () => path.join(config.dir(), "tv_trackpad_log.json");
function saveLog() {
  clearTimeout(logTimer);
  logTimer = null;
  try {
    fs.writeFileSync(logFile(), JSON.stringify(evAll));
  } catch (e) {
    LOG("log not saved", e.message);
  }
}
function loadLog() {
  try {
    const l = JSON.parse(fs.readFileSync(logFile(), "utf8")).map(String).slice(0, EV_KEPT);
    evAll.push(...l);
    // the sensor carries on with the newest ones, with their date
    for (const s of l
      .filter((x) => !x.includes("moves/10s:"))
      .slice(0, 15)
      .reverse())
      evLines.unshift({ s: s.slice(5), n: ++evSeq });
  } catch (_) {}
}
function countMove(dx, dy) {
  movesSent++;
  sumX += dx;
  sumY += dy;
  absX += Math.abs(dx);
}
// net and total horizontal distance: if net is near 0 while total is large, the moves cancel out
setInterval(() => {
  if (movesSent) {
    evlog("moves/10s:", movesSent, "net", sumX + "," + sumY, "total x", absX);
    movesSent = 0;
    sumX = sumY = absX = 0;
  }
}, 10000).unref();

module.exports = { LOG, evlog, evText, saveLog, loadLog, countMove, onLine: (fn) => (shown = fn) };

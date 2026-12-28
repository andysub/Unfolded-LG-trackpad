"use strict";
const fs = require("fs");
const path = require("path");
const config = require("./config");

const LOG = (...a) => console.log(new Date().toISOString(), "[trackpad]", ...a);

// A log kept by the integration: pointer connection opens and closes (with the TV's close code), page
// connections and moves per 10 s, to find out why the TV pointer jumps back to the centre (the TV
// re-centres it for every new pointer session). The "TV Trackpad log" sensor shows the newest 120
// events plus the last 8 movement lines, which would push everything else out. The last 600 lines are
// kept in tv_trackpad_log.json, so the log survives restarts.
const EV_SHOWN = 120,
  MOVES_SHOWN = 8,
  EV_KEPT = 600;
const evLines = [],
  moveLines = [],
  evAll = [];
let movesSent = 0,
  sumX = 0,
  sumY = 0,
  absX = 0,
  evSeq = 0,
  logTimer = null,
  showTimer = null,
  shown = () => {};
const evText = () =>
  [...evLines, ...moveLines]
    .sort((a, b) => b.n - a.n)
    .map((l) => l.s)
    .join(" | ")
    .slice(0, 12000) || "-";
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
  // several at once go out together
  if (!showTimer)
    showTimer = setTimeout(() => {
      showTimer = null;
      shown(evText());
    }, 300);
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
      .slice(0, 40)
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
// Things that come in quick succession, such as buttons and typed letters: counted, and logged when it has been quiet for a while.
const counts = {},
  countT = {};
function count(what, name) {
  const c = (counts[what] = counts[what] || new Map());
  c.set(name, (c.get(name) || 0) + 1);
  clearTimeout(countT[what]);
  countT[what] = setTimeout(() => {
    delete counts[what];
    evlog(what + ":", [...c].map(([k, n]) => (n > 1 ? k + " x" + n : k)).join(", "));
  }, 4000);
}
// net and total horizontal distance: if net is near 0 while total is large, the moves cancel out
setInterval(() => {
  if (movesSent) {
    evlog("moves/10s:", movesSent, "net", sumX + "," + sumY, "total x", absX);
    movesSent = 0;
    sumX = sumY = absX = 0;
  }
}, 10000).unref();

module.exports = { LOG, evlog, evText, saveLog, loadLog, countMove, count, onLine: (fn) => (shown = fn) };

// The connection to the integration, and what the status line says.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
const SENS = 1.6,
  ACCEL = 0.045,
  TAP_MS = 260,
  TAP_PX = 12, // how far a tap may roll from where it landed
  SCROLL = 0.6;
// For small targets: a slow finger moves the pointer less. Up to CRAWL (px per ms, about 4 mm/s) it does that part (AIM, a setting)
// of the normal distance, from STROLL (about 30 mm/s) all of it. The first LAND_MS of a touch stay on the page while the finger is
// within LAND_PX: that is it landing, or a tap, and a tap should click where the pointer was.
const CRAWL = 0.05,
  STROLL = 0.4,
  AIM = { normal: 0.35, light: 0.65, off: 1 },
  LAND_MS = 110,
  LAND_PX = 6;
const SPEEDS = { 1: 0.6, 2: 0.8, 3: 1, 4: 1.35, 5: 1.8 };
let opts = { speed: "3", aim: "normal" }; // the integration sends the saved ones
let ws = null,
  accX = 0,
  accY = 0,
  accS = 0;
const dot = document.getElementById("dot"),
  stxt = document.getElementById("stxt");

// Link health. Not connected (page <-> integration, or the TV) turns the pad red with what is
// wrong. A heartbeat catches a link that died while the remote slept: no answer within 3.5 s
// and the page reconnects at once instead of dropping moves into a dead socket.
let offT = null,
  lastPong = 0;
function setOffline(on) {
  document.body.classList.toggle("offline", on);
  ACC = on ? "229,83,59" : "59,108,255";
  try {
    kick();
  } catch (_) {}
}
function link(ok, now) {
  clearTimeout(offT);
  if (ok) setOffline(false);
  else if (now) setOffline(true);
  else offT = setTimeout(() => setOffline(true), 800);
}
function status(s) {
  const ok = s === "connected",
    err = s.startsWith("error");
  stxt.textContent = ok
    ? "TV connected"
    : s === "connecting"
      ? "Connecting to TV…"
      : s === "error: not paired"
        ? "Run the integration's setup first"
        : err
          ? "TV not reachable – is it on?"
          : s === "disconnected"
            ? "Reconnecting…"
            : s === "prompt"
              ? "Allow the connection on the TV"
              : s;
  dot.className = ok ? "ok" : err ? "err" : "wait";
  link(ok, err);
}
function connect() {
  const sock = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
  ws = sock;
  lastPong = performance.now();
  sock.onmessage = (e) => {
    lastPong = performance.now();
    try {
      const m = JSON.parse(e.data);
      if (m.t === "status") status(m.s);
      if (m.t === "options") {
        opts = m.v;
        showTune();
      }
    } catch (_) {}
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    status("disconnected");
    setTimeout(connect, 1000);
  };
}
function reconnectNow() {
  const old = ws;
  ws = null;
  status("disconnected");
  if (old) {
    old.onclose = null;
    old.onmessage = null;
    try {
      old.close();
    } catch (_) {}
  }
  connect();
}
setInterval(() => {
  if (!ws || ws.readyState !== 1) return;
  if (performance.now() - lastPong > 3500) {
    reconnectNow();
    return;
  }
  try {
    ws.send('{"t":"ping"}');
  } catch (_) {}
}, 1000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !ws || ws.readyState !== 1) return;
  lastPong = Math.min(lastPong, performance.now() - 2500);
  try {
    ws.send('{"t":"ping"}');
  } catch (_) {}
});
const send = (o) => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
};
connect();

// Pointer, Swipe and Circle.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// Pointer: slide to move the TV's pointer, tap = click.
// Swipe:   swipe = arrow button (keep going or hold to repeat), tap = OK, double tap = Back, long press = Menu.
// Circle:  draw circles to scroll, like an iPod click wheel. Clockwise = down.
// In full screen, holding CH+ or CH− turns sliding into scrolling in every mode; a short press scrolls a step.
const HOLD_MS = 550,
  HOLD_PX = 22,
  NOTCH = 40,
  JUMP_PX = 90;
const $ = (id) => document.getElementById(id);
const pad = $("pad"),
  cv = $("fx"),
  cx2 = cv.getContext("2d");
const MODES = ["pointer", "swipe", "circle"];
const HINTS = {
  pointer: "Slide to move · tap to click",
  swipe: "Swipe for arrows · hold to repeat · tap = OK · double tap = Back",
  circle: "Draw circles to scroll · clockwise = down",
};
let mode = "pointer";
try {
  const m = localStorage.getItem("tv_mode");
  if (MODES.includes(m)) mode = m;
} catch (_) {}
function setMode(m) {
  mode = m;
  try {
    localStorage.setItem("tv_mode", m);
  } catch (_) {}
  document.querySelectorAll("#modes button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  $("hint").textContent = HINTS[m];
  if (m === "circle") drawIdleRing();
  else if (!fx.running) cx2.clearRect(0, 0, cv.width, cv.height);
}
document.querySelectorAll("#modes button").forEach((b) =>
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    // Pointer once more: its settings
    if (b.dataset.m === "pointer" && mode === "pointer") return tune($("tune").hidden);
    tune(false);
    setMode(b.dataset.m);
  }),
);
// How the pointer moves: speed and slow aiming. They count at once, and the integration keeps them.
function tune(open) {
  $("tune").hidden = !open;
}
function showTune() {
  document.querySelectorAll("#tune button").forEach((b) => b.classList.toggle("on", opts[b.dataset.k] === b.dataset.v));
}
document.querySelectorAll("#tune button").forEach((b) =>
  b.addEventListener("click", () => {
    opts = { ...opts, [b.dataset.k]: b.dataset.v };
    showTune();
    send({ t: "set", k: b.dataset.k, v: b.dataset.v });
  }),
);
const btn = (n) => send({ t: "b", n });

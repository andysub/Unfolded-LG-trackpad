// The scroll strip, the buttons under the pad, and the remote's own.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
sizeCanvas();
setMode(mode);
track($("strip"), (dx, dy) => scrollBy(-dy * SCROLL));

document.querySelectorAll("button[data-b]").forEach((b) => b.addEventListener("click", () => send({ t: "b", n: b.dataset.b })));

// Physical d-pad and BACK arrive as keys (see the web view entity's button options).
const KEYS = { ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT", Enter: "ENTER", Escape: "BACK" };
addEventListener("keydown", (e) => {
  if (chKey(e, true)) return;
  const n = KEYS[e.key];
  if (n) {
    send({ t: "b", n });
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => {
  chKey(e, false);
});
document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

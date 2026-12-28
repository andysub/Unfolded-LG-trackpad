// Movement and scrolling on their way to the integration.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// Movement is accumulated and flushed once per frame (about 60 Hz). A frame is only asked for when
// something moved, so an idle page does no work.
let flushing = false;
const moved = () => {
  if (!flushing) {
    flushing = true;
    requestAnimationFrame(flush);
  }
};
// Whole steps only, the rest waits. The tiny extra makes up for sums that end at 2.9999999.
const whole = (v) => Math.trunc(v + Math.sign(v) * 1e-6);
function scrollBy(px) {
  accS += px;
  moved();
}
function flush() {
  flushing = false;
  const dx = whole(accX),
    dy = whole(accY),
    ds = whole(accS);
  if (dx || dy) {
    send({ t: "m", dx, dy });
    accX -= dx;
    accY -= dy;
  }
  if (ds) {
    send({ t: "s", dx: 0, dy: ds });
    accS -= ds;
  }
}

function track(el, onMove, onTap) {
  let id = null,
    lx = 0,
    ly = 0,
    t0 = 0,
    travel = 0;
  el.addEventListener("pointerdown", (e) => {
    if (id !== null) return;
    id = e.pointerId;
    lx = e.clientX;
    ly = e.clientY;
    t0 = performance.now();
    travel = 0;
    el.setPointerCapture(id);
    el.classList.add("active");
    e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - lx,
      dy = e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
    if (Math.hypot(dx, dy) > 90) return; // same jump guard as the pad
    travel += Math.abs(dx) + Math.abs(dy);
    onMove(dx, dy);
    e.preventDefault();
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    if (onTap && performance.now() - t0 < TAP_MS && travel < TAP_PX) onTap();
    id = null;
    el.classList.remove("active");
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

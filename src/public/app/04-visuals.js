// What the pad draws: glow, trail, ripples, arrows and the scroll ring.
// A chapter of the page's script: all chapters share one scope (see CONTRIBUTING.md).
// --- visuals: glow under the finger, fading trail, tap ripples, swipe chevrons and the scroll ring
let ACC = "59,108,255";
const fx = { trail: [], ripples: [], arrows: [], finger: null, ring: 0, ringFlash: 0, running: false };
function sizeCanvas() {
  const r = pad.getBoundingClientRect(),
    d = devicePixelRatio || 1;
  cv.width = Math.round(r.width * d);
  cv.height = Math.round(r.height * d);
  cx2.setTransform(d, 0, 0, d, 0, 0);
  if (mode === "circle" && !fx.running) drawIdleRing();
}
addEventListener("resize", sizeCanvas);
const local = (x, y) => {
  const r = pad.getBoundingClientRect();
  return { x: x - r.left, y: y - r.top };
};
const dims = () => [cv.width / (devicePixelRatio || 1), cv.height / (devicePixelRatio || 1)];
function kick() {
  if (!fx.running) {
    fx.running = true;
    requestAnimationFrame(draw);
  }
}
function ring(alpha) {
  const [w, h] = dims(),
    R = Math.min(w, h) * 0.3;
  cx2.lineWidth = 2;
  cx2.strokeStyle = "rgba(" + ACC + "," + alpha + ")";
  cx2.beginPath();
  cx2.arc(w / 2, h / 2, R, 0, Math.PI * 2);
  cx2.stroke();
  return [w / 2, h / 2, R];
}
function drawIdleRing() {
  const [w, h] = dims();
  cx2.clearRect(0, 0, w, h);
  ring(0.2);
}
function draw() {
  const [w, h] = dims(),
    now = performance.now();
  cx2.clearRect(0, 0, w, h);
  let busy = false;
  if (mode === "circle") {
    const [mx, my, R] = ring(0.2 + fx.ringFlash * 0.5);
    if (fx.finger) {
      cx2.fillStyle = "rgba(" + ACC + ",0.95)";
      cx2.beginPath();
      cx2.arc(mx + Math.cos(fx.ring) * R, my + Math.sin(fx.ring) * R, 5, 0, Math.PI * 2);
      cx2.fill();
    }
    if (fx.ringFlash > 0.01) {
      fx.ringFlash *= 0.85;
      busy = true;
    }
  }
  fx.trail = fx.trail.filter((p) => now - p.t < 260);
  if (fx.trail.length > 1) {
    cx2.lineCap = "round";
    cx2.lineJoin = "round";
    for (let i = 1; i < fx.trail.length; i++) {
      const a = fx.trail[i - 1],
        b = fx.trail[i],
        k = 1 - (now - b.t) / 260;
      cx2.strokeStyle = "rgba(" + ACC + "," + 0.45 * k + ")";
      cx2.lineWidth = 2 + 6 * k;
      cx2.beginPath();
      cx2.moveTo(a.x, a.y);
      cx2.lineTo(b.x, b.y);
      cx2.stroke();
    }
    busy = true;
  }
  if (fx.finger) {
    const f = fx.finger,
      gr = cx2.createRadialGradient(f.x, f.y, 0, f.x, f.y, 46);
    gr.addColorStop(0, shiftHeld ? "rgba(229,168,59,0.35)" : "rgba(" + ACC + ",0.32)");
    gr.addColorStop(1, "rgba(" + ACC + ",0)");
    cx2.fillStyle = gr;
    cx2.beginPath();
    cx2.arc(f.x, f.y, 46, 0, Math.PI * 2);
    cx2.fill();
    busy = true;
  }
  fx.ripples = fx.ripples.filter((r) => now - r.t < 380);
  for (const r of fx.ripples) {
    const k = (now - r.t) / 380;
    cx2.strokeStyle = (r.c || "rgba(" + ACC + ",") + 0.6 * (1 - k) + ")";
    cx2.lineWidth = 2;
    cx2.beginPath();
    cx2.arc(r.x, r.y, 8 + 34 * k, 0, Math.PI * 2);
    cx2.stroke();
    busy = true;
  }
  fx.arrows = fx.arrows.filter((a) => now - a.t < 320);
  for (const a of fx.arrows) {
    const k = (now - a.t) / 320,
      s = 22;
    cx2.strokeStyle = "rgba(216,220,230," + 0.8 * (1 - k) + ")";
    cx2.lineWidth = 4;
    cx2.lineCap = "round";
    cx2.save();
    cx2.translate(w / 2 + a.dx * 40 * k, h / 2 + a.dy * 40 * k);
    cx2.rotate(Math.atan2(a.dy, a.dx));
    cx2.beginPath();
    cx2.moveTo(-s / 2, -s);
    cx2.lineTo(s / 2, 0);
    cx2.lineTo(-s / 2, s);
    cx2.stroke();
    cx2.restore();
    busy = true;
  }
  if (busy) requestAnimationFrame(draw);
  else {
    fx.running = false;
    cx2.clearRect(0, 0, w, h);
    if (mode === "circle") drawIdleRing();
  }
}
const ripple = (x, y, c) => {
  const p = local(x, y);
  fx.ripples.push({ x: p.x, y: p.y, t: performance.now(), c });
  kick();
};
const arrow = (dir) => {
  const d = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }[dir];
  fx.arrows.push({ dx: d[0], dy: d[1], t: performance.now() });
  kick();
};

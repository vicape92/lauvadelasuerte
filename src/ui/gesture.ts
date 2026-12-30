import * as sound from "../audio";
export function gesture(
  stage: HTMLElement,
  button: HTMLButtonElement,
  drag: (x: number, y: number) => void,
  charge: (n: number) => void,
  reveal: () => void,
) {
  const ring = button.querySelector("circle")!;
  let pointer = -1,
    x = 0,
    y = 0,
    x0 = 0,
    y0 = 0,
    last = -1000,
    start = 0,
    raf = 0,
    moved = false,
    holding = false;
  function cancel() {
    cancelAnimationFrame(raf);
    charge(0);
    ring.style.opacity = "0";
    ring.style.strokeDashoffset = "100";
    sound.stop();
    holding = false;
  }
  function finish() {
    cancel();
    pointer = -1;
    last = -1000;
    if (!button.hidden) reveal();
  }
  function animate() {
    const p = Math.min(1, (performance.now() - start) / 800);
    charge(p);
    ring.style.opacity = "1";
    ring.style.strokeDashoffset = String(100 * (1 - p));
    if (p >= 1) finish();
    else raf = requestAnimationFrame(animate);
  }
  stage.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    stage.setPointerCapture(pointer);
    x0 = x = e.clientX;
    y0 = y = e.clientY;
    moved = false;
    start = performance.now();
    if (button.contains(e.target as Node)) {
      holding = true;
      sound.begin();
      animate();
    }
  };
  stage.onpointermove = (e) => {
    if (pointer !== e.pointerId) return;
    if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) > 9) {
      moved = true;
      last = -1000;
      cancel();
    }
    if (moved) drag(e.clientX - x, e.clientY - y);
    x = e.clientX;
    y = e.clientY;
  };
  stage.onpointerup = (e) => {
    if (pointer !== e.pointerId) return;
    const now = performance.now();
    if (holding) {
      if (now - start >= 800 || now - last < 330) {
        finish();
        return;
      }
      last = now - start < 300 ? now : -1000;
    }
    reset();
  };
  function reset() {
    cancel();
    pointer = -1;
  }
  stage.onpointercancel = reset;
  stage.onlostpointercapture = reset;
  stage.oncontextmenu = (e) => e.preventDefault();
  button.onclick = (e) => {
    if (e.detail === 0) finish();
  };
  window.addEventListener("blur", reset);
  return () => {
    reset();
    last = -1000;
  };
}

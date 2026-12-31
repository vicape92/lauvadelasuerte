let ctx: AudioContext | undefined,
  muted = false,
  active: GainNode | undefined;
export function unlock() {
  if (muted || !window.AudioContext) return;
  ctx ??= new AudioContext();
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}
function note(
  hz: number,
  end: number,
  duration: number,
  level: number,
  rise = false,
) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(),
    g = ctx.createGain(),
    t = ctx.currentTime;
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(end, t + duration);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + (rise ? 0.75 : 0.013));
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(t + duration);
  return g;
}
export function stop() {
  if (ctx && active) {
    active.gain.cancelScheduledValues(ctx.currentTime);
    active.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
  }
  active = undefined;
}
export function begin() {
  stop();
  active = note(250, 780, 0.84, 0.065, true);
}
export function pop() {
  stop();
  note(550, 85, 0.16, 0.17);
  [523.25, 659.26, 784, 1569].forEach((f, i) =>
    note(f, f, 2.1 - i * 0.25, 0.105 / (i + 1)),
  );
}
export function interact(kind: string) {
  if (!ctx || muted) return;
  if (kind === "clink") {
    note(2180, 2140, 0.36, 0.05);
    note(3290, 3260, 0.28, 0.035);
  } else if (kind === "chime") {
    note(293.66, 291, 1.35, 0.075);
    note(587.33, 584, 0.95, 0.04);
    note(880, 876, 0.55, 0.02);
  } else if (kind === "confetti") {
    note(420, 125, 0.11, 0.075);
    note(740, 980, 0.16, 0.035);
  } else if (kind === "boing") {
    note(523.25, 784, 0.18, 0.05);
    note(1046.5, 1318.5, 0.28, 0.032);
  } else if (kind === "firework") {
    note(360, 740, 0.22, 0.03);
    note(190, 72, 0.32, 0.065);
  } else if (kind === "frost") {
    note(1568, 2093, 0.38, 0.03);
    note(2349, 2637, 0.42, 0.024);
  } else if (kind === "love") {
    note(523.25, 526, 0.52, 0.042);
    note(659.25, 662, 0.56, 0.034);
    note(783.99, 788, 0.62, 0.026);
    note(1046.5, 1052, 0.48, 0.018);
  } else {
    note(1174.66, 1567.98, 0.32, 0.032);
    note(1760, 2093, 0.28, 0.022);
  }
}
export function toggle() {
  muted = !muted;
  if (muted) {
    stop();
    void ctx?.suspend();
  } else unlock();
  return muted;
}

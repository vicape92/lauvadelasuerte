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
export function toggle() {
  muted = !muted;
  if (muted) {
    stop();
    void ctx?.suspend();
  } else unlock();
  return muted;
}

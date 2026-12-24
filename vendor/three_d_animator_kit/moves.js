// MOVES: four ways to make a thing DO what the prompt says. "stretch the plant", "squish the mug", "make it jump", "take it apart".
//   stretch   a small dip, then it shoots up in 0.35 s, eases back a little and STAYS tall
//   squish    pressed flat in 0.18 s, HELD for 0.2 s, then it springs back with one overshoot
//   jump      a crouch, then real gravity up and down, a hard landing, one rock
//   apart     its layers lift off one after another, float, then drop and LOCK
//
// Every curve is a pure function of t and a start time (rule 1), so any frame can be rendered alone and a new voice take only
// needs new start times. Nothing here touches three.js: a curve returns a number, and you put that number on a scale or a height.
//
// See them on the starter film:   node render.mjs --video --n=4 --move=all --out=out/moves.mp4     (or index.html?play=1&move=all)
//   one at a time:                --move=stretch | squish | jump | apart
// film.js shows how each number is used (poseMoves). The rules that make them read are in references/moves.md.
//
// THE RULE THAT MATTERS MOST: give each move its own weight. If everything gets the same springy bounce, the film looks like a
// template. The plant's pot stays planted, the mug presses INTO the desk, the computer comes down hard, the machine locks shut.

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const backOut = (k, s = 1.4) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
export const GRAVITY = 9.8;   // m/s2: the starter film is in metres, so a jump takes as long as a real one

// 1. STRETCH. 0 = as it was, 1 = the peak, then it settles at (1 - back) and HOLDS there: the thing is taller now.
//    Put it on a scale: s.y = 1 + amount * k, s.x = s.z = 1 - thin * k (thinner as it gets longer, like rubber).
//    The origin of what you scale must be at its base (the rim of the pot), or it will lift off instead of growing.
export function stretchK(t, at, { rise = 0.35, back = 0.125, dip = 0.07, lead = 0.09 } = {}) {
  const d = t - at;
  if (d < -lead) return 0;
  if (d < 0) return -dip * Math.sin(Math.PI * (d + lead) / lead);          // anticipation: it ducks first
  if (d < rise) return 1 - Math.pow(1 - d / rise, 3);                      // shoots up, fast at first
  const e = d - rise; return (1 - back) + back * Math.exp(-e * 7) * Math.cos(e * 15);   // eases back and holds
}
// the wobble the stretched thing keeps for a moment (leaves shiver): 0, a decaying swing, 0
export const stretchShiver = (t, at, { rise = 0.35 } = {}) => { const e = t - at - rise * 0.85; return e > 0 ? Math.exp(-e * 5) * Math.sin(e * 22) : 0; };

// 2. SQUISH. 0 = as it was, 1 = fully pressed. It is HELD flat for a moment (a squish nobody can see is a twitch), then it
//    springs back and overshoots once (the curve goes a little below 0 = a little taller than before).
//    Put it on a scale and keep the volume: s.y = 1 - amount * k, s.x = s.z = 1 / Math.sqrt(s.y). 60 % of the height reads well.
export function squishK(t, at, { press = 0.18, hold = 0.2 } = {}) {
  const d = t - at;
  if (d <= 0) return 0;
  if (d < press) return easeInOut(d / press);
  if (d < press + hold) return 1 + 0.03 * Math.sin((d - press) / hold * Math.PI);
  const e = d - press - hold; return Math.exp(-e * 11) * Math.cos(e * 17);
}

// 3. JUMP. Real gravity: it leaves the ground at `at`, reaches h and lands at `land`. No easing curve gives this arc.
//    y       height above the ground (metres)
//    crouch  0..1..0 in the 0.1 s before take-off: squash it a little (s.y = 1 - 0.12 * crouch)
//    air     0..1..0 while it is up: tilt it a few degrees so it does not look like a lift
//    hit     1 at the landing, gone in 3 frames: one hard squash (s.y *= 1 - 0.09 * hit) and the frame to put the thud on
//    rock    a decaying swing after the landing: a lid, a screen or a handle that rocks once
//    land    the landing time, for the dust puff, the camera bump and the sound
export function jump(t, at, { h = 0.15, crouch = 0.10 } = {}) {
  const v = Math.sqrt(2 * GRAVITY * h), T = 2 * v / GRAVITY, d = t - at, land = at + T, l = t - land;
  return {
    y: d > 0 && d < T ? v * d - 0.5 * GRAVITY * d * d : 0,
    crouch: Math.sin(Math.PI * seg(t, at - crouch, at)),
    air: Math.sin(Math.PI * seg(t, at, land)),
    hit: l > 0 ? Math.exp(-l * 34) : 0,
    rock: l > 0 ? Math.exp(-l * 5) * Math.sin(l * 23) : 0,
    land,
  };
}

// 4. APART. 0 = one machine, 1 = its layers in the air. Out in 0.4 s with a small overshoot, held with a slow float, then
//    everything comes down in 0.2 s and LOCKS at `lock`. Give each layer its own lift and a small lag (0, 0.05, 0.10 s) so they
//    leave one after another: layer.position.y = rest + lift * apartK(t, at, lock, lag). The base never moves.
export function apartK(t, at, lock, lag = 0, { out = 0.4, snap = 0.2 } = {}) {
  const d = t - at - lag;
  if (d <= 0) return 0;
  const up = d < out ? backOut(d / out) : 1 + 0.012 * Math.sin((d - out) * 5.5);
  const b = seg(t, lock - snap + lag * 0.4, lock);
  return up * (1 - b * b * b);
}
// the knock when it locks: 1, a fast ring, 0. Put a few millimetres of it on the whole machine (and the clack on this frame).
export const lockShake = (t, lock) => { const d = t - lock; return d > 0 ? Math.exp(-d * 30) * Math.cos(d * 60) : 0; };

// ---------- the demo on the starter film: when each move starts for --move=<name> ----------
export const MOVES = ['stretch', 'squish', 'jump', 'apart', 'all'];
const OFF = 1e9;   // a move that never starts
export function schedule(name) {
  if (name === 'all') return { stretch: 1.0, squish: 2.2, jump: 3.3, apart: 4.3, lock: 5.4 };
  const s = { stretch: OFF, squish: OFF, jump: OFF, apart: OFF, lock: OFF };
  if (name === 'apart') return { ...s, apart: 2.0, lock: 3.4 };
  if (name in s) s[name] = 2.0;
  return s;
}
// what the screen types before each move (the prompt first, then the thing obeys)
export const PROMPTS = { stretch: '> stretch the plant', squish: '> squish the mug', jump: '> make it jump', apart: '> take it apart' };

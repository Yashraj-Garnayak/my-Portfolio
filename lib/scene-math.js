// Pure maths for the Three.js background (lib/scene.js and lib/rack.js).
export const UNITS = 12;
export const LEDS_PER_UNIT = 6;

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const span = (v, a, b) => clamp((v - a) / (b - a));

/** How visible the contact ring is: 0 until the contact section's top nears the window, then up to 1. */
export const presence = (contactTop, viewH) => smooth((viewH * .95 - contactTop) / (viewH * .75));

/** e: how far the journey has scrolled in. The cables drop first; only then does the rack power on. */
export function cablesAt(journeyTop, viewH) {
  const e = clamp((viewH - journeyTop) / viewH);
  return { e, drop: 1 - (1 - span(e, .2, .75)) ** 3, power: span(e, .75, .92) };
}

/** Which journey entry (0 = newest) owns a unit, counted from the top. */
export const groupOf = (unit, entries) => Math.floor((unit * entries) / UNITS);

/** An entry is reached once its top passes the line where the timeline is drawn. */
export const reached = (top, viewH) => top < viewH * .6;

/** A cloud of n points in a wide, thin ring. random() is injectable for the tests. */
export function ringPoints(n, random = Math.random) {
  const jitter = (s) => (random() - .5) * s;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = random() * Math.PI * 2;
    const r = 6.2 + jitter(1) * jitter(5);
    out.set([Math.cos(a) * r, jitter(.35), Math.sin(a) * r], i * 3);
  }
  return out;
}

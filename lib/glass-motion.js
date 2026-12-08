// Work-section glass motion: reads the DOM, steps the springs and hands one frame to lib/glass-gl.js.
// Runs inside the hero engine's own frame (see setGalleryHook), so refraction edges never trail the cards.
import { span } from './hero-engine.js';
import { deckRect } from './glass-math.js';

// Critically-ish damped spring, semi-implicit Euler. dt in seconds, clamped so a tab switch cannot explode it.
export function springStep(s, target, dt, k = 170, ratio = .9) {
  const h = Math.min(dt, .05);
  const v = s.v + (k * (target - s.x) - 2 * Math.sqrt(k) * ratio * s.v) * h;
  return { x: s.x + v * h, v };
}
export const springMoving = (s, target) => Math.abs(s.x - target) > .002 || Math.abs(s.v) > .002;

// Page rect -> pin-local rect.
export const toLocal = (r, o) => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
export const hits = (r, w, h) => r.x < w && r.y < h && r.x + r.w > 0 && r.y + r.h > 0;

// The hero canvas only changes when the engine painted it; hover-only wakes and (on touch) every second frame skip the upload.
export const uploadDue = ({ first, hoverOnly, coarse, n }) => first || (!hoverOnly && (!coarse || n % 2 === 0));

// Card DOM rect -> shader rect: CENTRE x,y in pin-local px. Deck poses come in degrees; deckRect wants radians.
export function cardRect(b, pr, pose, row, offW, offH) {
  if (row || !pose) return { x: b.left - pr.left + b.width / 2, y: b.top - pr.top + b.height / 2, w: b.width, h: b.height, ang: 0 };
  const rad = Math.PI / 180;
  const d = deckRect(b, offW, offH, { ...pose, tip: pose.tip * rad, turn: pose.turn * rad });
  return { ...d, x: d.x - pr.left, y: d.y - pr.top };
}

const MAX_CARDS = 8;

export function startGlassMotion({ glass, pin, stage, panelEl, cards, setHook, wake }) {
  const source = stage.querySelector('canvas');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const hov = cards.map(() => ({ x: 0, v: 0 }));
  const want = cards.map(() => 0);
  const mouse = { x: 0, y: 0 };
  let light = { x: -2.36, v: 0 };
  let live = false; // Work is drawn right now
  let woken = false; // the next frame was asked for by a pointer, not by scrolling
  let first = true;
  let n = 0;
  let lastY = -1;
  let last = 0;
  let pointerSeen = false;

  const poke = () => { if (live) { woken = true; wake(); } };
  const set = (i, v) => () => { want[i] = v; poke(); };
  const off = new AbortController();
  const { signal } = off;
  cards.forEach((c, i) => {
    c.addEventListener('pointerenter', set(i, 1), { signal });
    c.addEventListener('pointerleave', set(i, 0), { signal });
    c.addEventListener('focusin', set(i, 1), { signal });
    c.addEventListener('focusout', set(i, 0), { signal });
  });
  pin.addEventListener('pointermove', (e) => {
    const p = pin.getBoundingClientRect();
    mouse.x = e.clientX - p.left;
    mouse.y = e.clientY - p.top;
    pointerSeen = true;
    poke();
  }, { signal, passive: true });

  function onGallery(g) {
    if (!g.rise || document.hidden) {
      if (live || first) glass.clear();
      live = false;
      return false;
    }
    const pr = pin.getBoundingClientRect(); // read only once there is something to draw: no forced layout while Work is below
    if (pr.bottom <= 0 || pr.top >= innerHeight) {
      if (live || first) glass.clear();
      live = false;
      return false;
    }
    live = true;
    const now = performance.now() / 1000;
    const dt = last ? now - last : 1 / 60;
    last = now;

    const sr = stage.getBoundingClientRect();
    const W = pr.width;
    const H = pr.height;
    const panelA = span(g.rise, [0, .7]);
    const cardA = span(g.rise, [.55, 1]);
    const panel = panelA > .01 ? { ...toLocal(panelEl.getBoundingClientRect(), pr), a: panelA } : null;

    const out = [];
    cards.forEach((c, i) => {
      const pose = g.poses?.[i];
      const a = (g.row ? 1 : pose?.opacity ?? 0) * cardA;
      if (a <= .03 || out.length >= MAX_CARDS) return;
      const b = c.getBoundingClientRect();
      if (hits(toLocal(b, pr), W, H)) out.push({ ...cardRect(b, pr, pose, g.row, c.offsetWidth, c.offsetHeight), a, hover: i });
    });
    out.reverse(); // the shader draws later cards on top; the engine's z-index puts card 0 in front

    let moving = false;
    for (let i = 0; i < hov.length; i++) {
      hov[i] = springStep(hov[i], want[i], dt);
      moving ||= springMoving(hov[i], want[i]);
    }
    const cards2 = out.map(({ hover, ...c }) => ({ ...c, hover: hov[hover].x }));

    // light leans toward the pointer, with a slow drift so the highlight is never dead still
    const ref = panel ?? { x: 0, y: 0, w: W, h: H };
    const aim = pointerSeen ? Math.atan2(mouse.y - (ref.y + ref.h / 2), mouse.x - (ref.x + ref.w / 2)) : -2.36;
    const d = Math.atan2(Math.sin(aim - light.x), Math.cos(aim - light.x));
    light = springStep(light, light.x + d, dt, 40); // target is the wrapped aim, so it never spins the long way
    moving ||= Math.abs(d) > .01;

    const hoverOnly = woken && scrollY === lastY && !g.gliding;
    woken = false;
    lastY = scrollY;
    if (uploadDue({ first, hoverOnly, coarse, n: n++ })) glass.uploadSource(source);
    first = false;
    glass.draw({
      srcOff: [pr.left - sr.left, pr.top - sr.top], srcSize: [sr.width, sr.height],
      panel, clip: g.row ? panel : null, cards: cards2, mouse: [mouse.x, mouse.y], light: light.x + .15 * Math.sin(now * .2), time: now,
    });
    return moving;
  }

  setHook(onGallery);
  return () => {
    setHook(null);
    off.abort();
    glass.clear();
  };
}

// The scroll engine of the home page. Importable in Node: nothing touches the DOM until startHeroEngine().
// The opening: the bare bust rises, then headphones and glasses fall. Pictures in frames/intro/d/ and /m/.
export const INTRO = { d: 49, m: 49 };
export const RISE_MS = 1100;     // the bust and the name rise from below the screen
export const INTRO_HOLD = 200;   // milliseconds the bare bust holds before anything falls
const INTRO_WAIT = 5000;  // if nothing has started falling by then, skip to the first scroll picture
// The picture sequence that keeps the sphere moving at the end: frames/loop/d/ and /m/.
export const LOOP = { d: 72, m: 72 }; // LOOP_COUNT in source/render.py
const LOOP_FPS = 24;
const LOOP_REWIND = 3;    // loop pictures per 60th of a second back to the first one when scrolling up
// Scroll range in which the name sinks away; it must end before the pictures turn opaque (ALPHA_UNTIL in render.py).
export const NAME_OUT = [.20, .30];
// While the name shows, the landscape bust is drawn smaller and moved so the head sits near the middle.
export const LAND = { scale: .92, headX: .5875, aimX: .525 };
// The text beside the rope: [element id, from, to] in hero scroll.
// s3 starts at .88, where the sphere is finished (DONE in source/render.py), so it is swirling whenever that text shows
export const BLOCKS = [['s2', .32, .78], ['s3', .88, 1]];
// Widths of the scroll pictures in pixels. Their scroll positions come from frames/<key>/index.json.
const SRC_W = { d: 1600, m: 720 };
// Decoded pictures are big, so only those near the current one are kept: more in the direction of travel.
const AHEAD = 16;
const BEHIND = 4;
const DECODES = 4; // at a time
const STEP_MS = 1000 / 60;
// Once the scroll has been still this long, playback settles on a whole picture: a half-and-half blend shows two ropes.
const REST_MS = 150;
// The project flashcards: how much of the scroll each one gets, in screen heights.
const CARD_STEP = .65;
// Screen heights the first and the last card rest, once the glass is in place and before it leaves.
export const HOLD = [.45, .3];
const TYPE_SPEED = 260; // characters a second in a card's code window

export const clamp = (v) => Math.min(1, Math.max(0, v));
export const progressOf = (top, height, viewH) => (height > viewH ? clamp(-top / (height - viewH)) : 0);
// A scroll position as a fractional picture number. table.p holds the scroll position of every picture.
export function frameFor(p, table) {
  const at = table.p;
  let low = 0;
  let high = at.length - 1;
  if (p <= at[low]) return low;
  if (p >= at[high]) return high;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (at[middle] <= p) low = middle;
    else high = middle;
  }
  return low + (p - at[low]) / (at[high] - at[low]);
}
// And back: the scroll position that the picture on screen belongs to.
export const progressAt = (s, table) => {
  const i = Math.floor(s);
  return table.p[i] + ((table.p[i + 1] ?? table.p[i]) - table.p[i]) * (s - i);
};
export const maxStep = (gap) => Math.min(3, Math.max(1, (Math.abs(gap) - 12) / 12));
// Playback is separate from the scroll: it glides toward the target picture, never faster than one picture per
// 60th of a second up to 24 behind, rising smoothly to three at 48 behind, so a flick cannot make the cables jump
// and the speed never switches abruptly.
// dt is capped, so a late paint does not move two pictures at once.
export function chase(shown, target, dt = STEP_MS) {
  const ms = Math.min(dt, STEP_MS);
  const gap = target - shown;
  const limit = (maxStep(gap) * ms) / STEP_MS;
  const next = shown + Math.max(-limit, Math.min(limit, gap * (1 - Math.exp(-ms / 96))));
  return Math.abs(target - next) < .02 ? target : next;
}
// How far from `from` toward `to` playback may go without needing a picture that is not ready.
export function reach(from, to, ready) {
  if (to > from) {
    for (let i = Math.floor(from) + 1; i <= Math.ceil(to); i++) if (!ready(i)) return Math.max(from, i - 1);
  } else {
    for (let i = Math.ceil(from) - 1; i >= Math.floor(to); i--) if (!ready(i)) return Math.min(from, i + 1);
  }
  return to;
}
// The pictures to hold decoded, most urgent first. dir is 1 or -1; a loop wraps around its n pictures.
export function decodeWindow(centre, dir, n, wrap = false) {
  const near = [centre];
  for (let d = 1; d <= AHEAD; d++) {
    near.push(centre + dir * d);
    if (d <= BEHIND) near.push(centre - dir * d);
  }
  return wrap ? near.map((i) => ((i % n) + n) % n) : near.filter((i) => i >= 0 && i < n);
}
export const activeBlock = (p) => BLOCKS.find(([, from, to]) => p >= from && p <= to)?.[0] ?? null;
// Same smoothstep as span() in source/render.py.
export const span = (p, [a, b]) => {
  const t = clamp((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// An opening that could not play at load is still owed. 'leave': the page started further down, so first
// wait for the visitor to be away from the top. 'top': play it at the next paint of the top of a visible page.
export function nextIntro(due, y, hidden) {
  if (due === 'leave') return { due: y > 4 ? 'top' : 'leave', start: false };
  if (due === 'top' && y <= 4 && !hidden) return { due: null, start: true };
  return { due, start: false };
}
// ms since the rise began -> how much of the rise is left (1 to 0) and which intro picture to show, -1 once over.
export const introAt = (ms, n) => {
  const falling = ms - RISE_MS - INTRO_HOLD;
  const i = falling < 0 ? 0 : 1 + Math.floor((falling * 24) / 1000);
  return { dy01: (1 - clamp(ms / RISE_MS)) ** 3, frame: i < n ? i : -1 };
};
// Position in the loop, in pictures: the whole part is the picture, the rest is the blend into the next.
export const loopAt = (ms, n = LOOP.d) => ((ms * LOOP_FPS) / 1000) % n;
export const litCount = (p, n) => Math.round(clamp(p) * n);
// Scroll through the deck (0 to 1) -> which card is in front; 2.5 is halfway from the third to the fourth.
// Each card rests for half of its stretch, so it can be read.
export const deckAt = (g, n) => {
  const raw = clamp(g) * (n - 1);
  const i = Math.floor(raw);
  return i + span(raw - i, [.25, .75]);
};
// Wide screens: how far the row of cards has moved left, for a scroll through it of 0 to 1.
export const rowShift = (g, range) => 0 - clamp(g) * Math.max(0, range);
// How a flashcard sits when the front of the deck is at f: waiting cards peek from behind, read cards fly off.
// Work-section glass (components/WorkGlass.jsx): a hook the engine calls after renderGallery, in its own frame.
let galleryHook = null;
let galleryWake = () => {};
export const setGalleryHook = (fn) => { galleryHook = fn; };
export const wakeGallery = () => galleryWake();
export function cardPose(i, f) {
  const d = f - i;
  if (d > 0) {
    return { y: -d * 125, x: -d * 18, turn: -d * 10, tip: d * 24, scale: 1, opacity: clamp(1 - d * 1.25), text: clamp(1 - d * 1.6), front: d < .5 };
  }
  const k = -d;
  return { y: Math.min(k, 3) * 3.2, x: 0, turn: 0, tip: -Math.min(k, 1) * 10, scale: 1 - .06 * Math.min(k, 3),
    opacity: clamp(1 - .32 * k), text: clamp(1 - k * 1.9), front: k <= .5 };
}
// Portrait frames have the top of the bust 17% down. Crop less off the top, so it stays below the menu.
export const portraitTop = (viewH, drawnH, menuH) => Math.min(0, Math.max((viewH - drawnH) / 2, menuH - .17 * drawnH));

// Where a W x H picture lands when it covers a w x viewH screen.
export function pictureBox(w, viewH, W, H, isPortrait, menuBottom) {
  const scale = Math.max(w / W, viewH / H);
  const dw = W * scale;
  const dh = H * scale;
  return { x: (w - dw) / 2, y: isPortrait ? portraitTop(viewH, dh, menuBottom) : (viewH - dh) / 2, w: dw, h: dh };
}

// How far below its place the bust and the name are drawn; at dy01 = 1 they are fully off the screen.
export const riseDy = (dy01, viewH) => dy01 * viewH;
// Landscape: box is the covering picture on a screen w wide; k goes from 1 (name showing) to 0 (box unchanged).
export function heroPlace(box, w, k) {
  const s = 1 - (1 - LAND.scale) * k;
  const dw = box.w * s;
  const dh = box.h * s;
  const x = box.x + (box.w - dw) / 2;
  return { x: x + (LAND.aimX * w - (x + LAND.headX * dw)) * k, y: box.y + box.h - dh, w: dw, h: dh };
}

export function loadOrder(n) {
  const order = new Set();
  for (const step of [16, 8, 4, 2, 1]) for (let i = 0; i < n; i += step) order.add(i);
  return [...order];
}

export function nearestLoaded(i, loaded) {
  for (let d = 0; d <= Math.max(i, loaded.length); d++) {
    if (loaded[i - d]) return i - d;
    if (loaded[i + d]) return i + d;
  }
  return -1;
}

// The next picture to download: the nearest one not yet requested around `centre` (up to 2*AHEAD in the
// heading `dir`, BEHIND the other way), else the next of the coarse `queue`. Pure; the caller records it.
export function nextToLoad(queue, centre, dir, n, requested) {
  const d = dir < 0 ? -1 : 1;
  for (let k = 0; k <= 2 * AHEAD; k++) {
    for (const i of [centre + d * k, k > 0 && k <= BEHIND ? centre - d * k : -1]) {
      if (i >= 0 && i < n && !requested.has(i)) return i;
    }
  }
  return queue.find((i) => !requested.has(i));
}

// How many scroll pictures may download at once. The first picture always loads; the rest wait for the
// opening's pictures and for `released` (page loaded and idle, or the visitor interacted).
// `warm` (opening ready, not yet released) lets 2 download, the pump keeping them to the first AHEAD pictures.
export const loadLimit = (found, introWaiting, released, warm = false) => (!found ? 1 : introWaiting ? 0 : released ? 6 : warm ? 2 : 0);

export function startHeroEngine() {
  const root = document.documentElement;
  const hero = document.getElementById('hero');
  if (!hero) return () => {};
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const name = hero.querySelector('.name');
  const role = hero.querySelector('.role');
  const blocks = [...hero.querySelectorAll('.block')];
  const cta = hero.querySelector('.cta');
  const bar = document.querySelector('.progress');
  const header = document.querySelector('header');
  const gallery = document.getElementById('work');
  const cards = [...gallery.querySelectorAll('.cards > li')];
  const glass = gallery.querySelector('.glass');
  const rail = gallery.querySelector('.rail');
  const row = rail.querySelector('.cards');
  const statement = document.querySelector('.statement');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia('(orientation: portrait)');
  const wide = matchMedia('(min-width: 1000px) and (min-height: 600px) and (orientation: landscape)');
  const events = new AbortController(); // removes every listener at once
  const listen = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: events.signal });
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };
  let dead = false; // set by the cleanup, so pictures still downloading do nothing
  let raf = 0;
  const sets = {}; // one per frame folder, so a missing file is only requested once
  let queued = false;
  let shown = null; // the picture on screen, as a fractional picture number; null means jump to the target
  let pumped = -1; // the picture the download order last centred on
  let heading = 1; // the direction playback last moved in
  let scrolled = -1; // the last hero scroll position, and when it last changed
  let movedAt = 0;
  let intro = null; // set while the opening is downloading or playing
  // Held back so the page can settle: false until `load` + idle, the first scroll/pointer/key, or a deep link.
  let released = scrollY > 4 || !!(location.hash && location.hash !== '#hero');
  let introDue = null; // see nextIntro
  let loop = null; // set while the end loop is playing or fading out
  let last = null; // time of the previous paint while gliding; null after a pause
  // ?herostats: skips = paints that moved further than the limit, stale = paints missing a downloaded picture
  const stats = new URLSearchParams(location.search).has('herostats')
    ? { skips: 0, stale: 0, draws: 0, dts: [], get dtP95() {
      return [...this.dts].sort((a, b) => a - b)[Math.floor(this.dts.length * .95)] ?? 0;
    } }
    : null;
  if (stats) window.__hero = stats;
  let menuBottom = 0; // measured on load and resize, not in every paint

  let hairLine = 0; // phones: the hair only reaches into the last line of the name, so it stays readable
  const measureMenu = () => {
    menuBottom = header.getBoundingClientRect().bottom;
    hairLine = name.offsetTop + .75 * name.offsetHeight;
  };
  const scrubbing = () => root.classList.contains('scrub');
  const setKey = () => (portrait.matches ? 'm' : 'd');
  const schedule = () => {
    if (queued || dead) return;
    queued = true;
    raf = requestAnimationFrame(render);
  };

  const newStore = () => ({ blobs: [], bitmaps: [], decoding: new Set() }); // blobs: downloaded; bitmaps: decoded

  function currentSet() {
    const key = setKey();
    return (sets[key] ??= {
      key, table: null, asked: false, frames: newStore(), queue: [], requested: new Set(), busy: 0, found: false,
      loop: newStore(), loopQueue: [...Array(LOOP[key]).keys()], loopBusy: 0, loopCount: 0,
    });
  }

  async function fetchFile(path) {
    const response = await fetch(path, { signal: events.signal });
    if (!response.ok) throw new Error(response.statusText);
    return response;
  }
  const picturePath = (folder, i) => `/frames/${folder}/${String(i + 1).padStart(4, '0')}.webp`;

  async function loadTable(set) {
    set.asked = true;
    try {
      const table = await (await fetchFile(`/frames/${set.key}/index.json`)).json();
      if (!(table.p?.length > 1)) return;
      set.table = table;
      set.queue = loadOrder(table.p.length);
      pump(set);
      schedule();
    } catch {
      // no table means there are no frames: leave the plain background
    }
  }

  async function loadFrame(set, i) {
    set.busy++;
    try {
      set.frames.blobs[i] = await (await fetchFile(picturePath(set.key, i))).blob();
      set.found = true;
      schedule();
    } catch {
      // A missing first frame means there are no frames: leave the plain background.
      if (i === 0) set.queue = [];
    }
    set.busy--;
    pump(set);
  }

  function pump(set) {
    if (dead || !scrubbing() || set !== currentSet()) return;
    if (!set.asked) loadTable(set);
    // the first picture comes first, then the whole drop, then the rest of the scroll
    const limit = loadLimit(set.found, !!intro && !intro.ready, released, true);
    const { queue, requested } = set;
    while (set.busy < limit) {
      while (queue.length && requested.has(queue[0])) queue.shift();
      if (!queue.length) break;
      const i = nextToLoad(queue, Math.floor(shown ?? 0), heading, set.table.p.length, requested);
      if (i === undefined || (!released && set.found && i > AHEAD)) break; // warm-up stays near the start
      requested.add(i);
      loadFrame(set, i);
    }
  }

  // Off the main thread where the browser can; an ordinary image where it cannot.
  async function decodeBlob(blob) {
    try {
      return await createImageBitmap(blob);
    } catch {
      const img = new Image();
      const url = URL.createObjectURL(blob);
      try {
        img.src = url;
        await img.decode();
        return img;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }

  async function decodeFrame(set, store, i) {
    store.decoding.add(i);
    try {
      const picture = await decodeBlob(store.blobs[i]);
      // too late: the engine stopped or the phone was turned
      if (dead || !scrubbing() || set.key !== setKey()) picture.close?.();
      else store.bitmaps[i] = picture;
    } catch {
      // a broken file: forget it, so it is not tried again
      delete store.blobs[i];
    }
    store.decoding.delete(i);
    schedule();
  }

  function closeBitmaps(set) {
    for (const store of [set.frames, set.loop]) {
      store.bitmaps.forEach((picture) => picture.close?.());
      store.bitmaps.length = 0;
    }
  }

  // Closes decoded pictures outside the wanted ones and decodes the wanted, most urgent first.
  function decodeNear(set, store, wanted) {
    const keep = new Set(wanted);
    // kept until a closer one is ready, so a jump never blanks
    if (wanted.length) keep.add(nearestLoaded(wanted[0], store.bitmaps));
    store.bitmaps.forEach((picture, i) => {
      if (keep.has(i)) return;
      picture.close?.();
      delete store.bitmaps[i];
    });
    for (const i of wanted) {
      if (set.frames.decoding.size + set.loop.decoding.size >= DECODES) return;
      if (store.blobs[i] && !store.bitmaps[i] && !store.decoding.has(i)) decodeFrame(set, store, i);
    }
  }

  async function loadLoopFrame(set, i) {
    set.loopBusy++;
    try {
      set.loop.blobs[i] = await (await fetchFile(picturePath(`loop/${set.key}`, i))).blob();
      set.loopCount++;
      schedule();
    } catch {
      // The loop only plays when complete, so one missing picture ends the download.
      set.loopQueue = [];
    }
    set.loopBusy--;
    pumpLoop(set);
  }

  // Only 3 at a time: the local server drops connections under load.
  function pumpLoop(set) {
    if (dead || !scrubbing() || set !== currentSet()) return;
    while (set.loopBusy < 3 && set.loopQueue.length) loadLoopFrame(set, set.loopQueue.shift());
  }

  function endIntro() {
    if (!intro) return;
    intro = null;
    pump(currentSet());
    schedule();
  }

  function startIntro() {
    if (!scrubbing()) return;
    // menu links leave #work and the like in the address, and a reload restores the scroll position
    if (scrollY > 4 || (location.hash && location.hash !== '#hero')) {
      introDue = 'leave';
      return;
    }
    // a hidden tab would use up the time limit before anyone saw anything
    if (document.hidden) {
      introDue = 'top';
      return;
    }
    beginIntro();
  }

  function beginIntro() {
    const run = (intro = { key: setKey(), images: [], ready: false, start: null, falling: false });
    const pictures = Array.from({ length: INTRO[run.key] }, async (_, i) => {
      const img = new Image();
      img.src = `/frames/intro/${run.key}/${String(i + 1).padStart(4, '0')}.webp`;
      await img.decode();
      run.images[i] = img;
      if (i === 0) schedule();
    });
    Promise.all(pictures).then(() => {
      if (dead) return;
      run.ready = true;
      pump(currentSet());
      schedule();
    }, () => {
      if (intro === run) endIntro();
    });
    later(() => {
      if (intro !== run || run.falling) return;
      if (document.hidden) introDue = 'top';
      endIntro();
    }, INTRO_WAIT);
  }

  // Draws one picture. dy is the rise; p (the scroll position) moves a landscape bust while the name shows.
  function drawCover(img, w, h, p, dy = 0) {
    const isPortrait = portrait.matches;
    const cover = pictureBox(w, h, img.naturalWidth ?? img.width, img.naturalHeight ?? img.height, isPortrait, menuBottom);
    const box = heroPlace(cover, w, isPortrait ? 0 : 1 - span(p, NAME_OUT));
    // .17: how far down the portrait picture the top of the hair is
    const lower = isPortrait ? Math.max(0, hairLine - (cover.y + .17 * cover.h)) * (1 - span(p, NAME_OUT)) : 0;
    ctx.drawImage(img, box.x, box.y + dy + lower, box.w, box.h);
  }

  // The name stands behind the bust: it rises with it, then sinks and fades before the pictures turn opaque.
  function placeName(p, dy, viewH, visible = true) {
    const gone = span(p, NAME_OUT);
    name.style.opacity = visible ? 1 - gone : 0;
    name.style.transform = `translateY(${dy + gone * viewH * .3}px)`;
    role.style.opacity = 1 - gone;
  }

  // The two pictures around position s, mixed exactly: added with weights that sum to 1, for RGB and RGBA alike.
  // Without both, the nearest decoded picture is drawn alone.
  function drawAt(bitmaps, s, n, w, viewH, p) {
    const a = Math.floor(s);
    const t = s - a;
    const first = bitmaps[a % n];
    const second = bitmaps[(a + 1) % n];
    if (!first || (t > 0 && !second)) {
      const near = nearestLoaded(Math.round(s) % n, bitmaps);
      if (near >= 0) drawCover(bitmaps[near], w, viewH, p);
      return;
    }
    ctx.globalAlpha = 1 - t;
    drawCover(first, w, viewH, p);
    if (t > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = t;
      drawCover(second, w, viewH, p);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  // The sphere keeps moving at the end of the scroll. Loop picture 1 is the last scroll picture, so the loop
  // starts without a seam; scrolling up first runs it back there, so two sets of cables are never mixed.
  function playLoop(set, atEnd, dt) {
    const n = LOOP[set.key];
    const complete = set.loopCount === n;
    if (loop && (loop.key !== set.key || !complete)) loop = null;
    if (!loop && atEnd && complete && set.loop.bitmaps[0]) loop = { key: set.key, at: 0 };
    if (!loop) return;
    let next = loop.at + (LOOP_FPS * Math.min(dt, 50)) / 1000;
    let dir = 1;
    if (!atEnd) {
      const home = Math.round(loop.at / n) * n;
      if (loop.at === home) {
        loop = null;
        return;
      }
      dir = Math.sign(home - loop.at);
      next = loop.at + dir * Math.min(Math.abs(home - loop.at), (LOOP_REWIND * Math.min(dt, STEP_MS)) / STEP_MS);
    }
    decodeNear(set, set.loop, decodeWindow(Math.floor(loop.at) % n, dir, n, true));
    loop.at = reach(loop.at, next, (i) => set.loop.bitmaps[((i % n) + n) % n]);
  }

  // Returns true while playback is still catching up with the scroll position, or the loop is running.
  // The layout (box, deck, w, viewH) was measured by render() before anything was changed.
  function renderHero({ box, deck, w, viewH }, dt) {
    const progress = progressOf(box.top, box.height - deck, viewH);
    const set = currentSet();
    const { table, frames } = set;
    const n = table?.p.length ?? 0;
    if (progress !== scrolled) {
      scrolled = progress;
      movedAt = performance.now();
    }
    const resting = performance.now() - movedAt >= REST_MS;
    const exact = table ? frameFor(progress, table) : 0;
    const target = resting ? Math.round(exact) : exact;
    const gone = box.bottom <= 0;
    if (table) {
      if (shown === null || gone) {
        shown = target;
        loop = null;
      } else if (!loop) {
        // a picture that is downloaded but not decoded yet stops playback until it is ready
        const next = reach(shown, chase(shown, target, dt), (i) => frames.bitmaps[i] || !frames.blobs[i]);
        if (stats && Math.abs(next - shown) > maxStep(target - shown) + 1e-6) stats.skips++;
        heading = Math.sign(target - shown) || heading;
        shown = next;
        if (Math.floor(shown) !== pumped) {
          pumped = Math.floor(shown);
          pump(set);
        }
      } else if (target < n - 1) {
        heading = -1;
      }
    }
    // past the last picture the scroll goes on by itself: the sphere is finished and the loop moves it
    const p = !table || shown === null ? progress : shown >= n - 1 ? Math.max(progress, table.done) : progressAt(shown, table);
    const active = activeBlock(p);
    for (const block of blocks) block.toggleAttribute('data-active', block.id === active);
    cta.classList.toggle('on', p >= .92);
    root.classList.toggle('roped', p >= NAME_OUT[1]);
    root.classList.toggle('started', p > .02);
    // scrolling, or turning the phone, skips the drop
    if (intro && (progress > .005 || intro.key !== setKey())) endIntro();
    if (gone) {
      loop = null;
      return false;
    }

    // no sharper than the pictures themselves
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.max(1, SRC_W[set.key] / w));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(viewH * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(viewH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, viewH); // the name and the background colour are behind the canvas
    if (table) {
      const centre = Math.floor(shown);
      // while downloading, the nearest picture there is stands in
      const standIn = frames.blobs[centre] ? [] : [nearestLoaded(centre, frames.blobs)];
      decodeNear(set, frames, [...standIn, ...decodeWindow(centre, heading, n)]);
    }
    if (intro) {
      // nothing shows until the bare bust is there, so the name never appears ahead of it
      if (!intro.images[0]) {
        placeName(p, 0, viewH, false);
        return false;
      }
      const now = performance.now();
      intro.start ??= now;
      const ready = intro.ready && Boolean(frames.bitmaps[0]);
      // risen but still downloading: hold the clock at the end of the rise
      if (!ready && now - intro.start > RISE_MS) intro.start = now - RISE_MS;
      const { dy01, frame } = introAt(now - intro.start, INTRO[intro.key]);
      if (frame >= 0) {
        intro.falling ||= frame > 0;
        const dy = riseDy(dy01, viewH);
        placeName(p, dy, viewH);
        drawCover(intro.images[frame], w, viewH, p, dy);
        return ready || dy01 > 0;
      }
      endIntro();
    }
    placeName(p, 0, viewH);
    if (!table) return false;
    // after the scroll pictures; but someone already near the end gets the swirl without waiting for all of them
    if (progress >= .8 || (progress >= .5 && !set.queue.length && !set.busy)) pumpLoop(set);
    const atEnd = target === n - 1 && shown === n - 1;
    playLoop(set, atEnd, dt);
    if (!loop) {
      // near the end the first loop pictures are decoded ahead of time
      decodeNear(set, set.loop, set.loopCount === LOOP[set.key] && n - 1 - shown < 24 ? decodeWindow(0, 1, LOOP[set.key], true) : []);
    }
    if (stats) {
      stats.draws++;
      const a = Math.floor(shown);
      const missing = (i) => frames.blobs[i] && !frames.bitmaps[i];
      if (!loop && (missing(a) || (shown > a && missing(a + 1)))) stats.stale++;
    }
    if (loop) drawAt(set.loop.bitmaps, loop.at, LOOP[set.key], w, viewH, p);
    else drawAt(frames.bitmaps, shown, n, w, viewH, p);
    return shown !== target || !resting || loop !== null;
  }

  // The projects: a glass screen rises in front of the moving sphere, then the cards come one at a time.
  // The section lies over the end of the hero, so the hero's picture stays behind the glass.
  const deckRun = () => (gallery.classList.contains('deck') ? gallery.offsetHeight : 0);

  let travel = 0; // scroll distance in which the cards move, between the two rests
  let range = 0; // wide screens: how far the row can move
  let atRest = false; // the glass and cards already sit in their below-the-screen state, so renderGallery can skip
  let glassOpacity = ''; // what renderGallery last wrote to the glass
  let glassTransform = '';
  function sizeGallery() {
    atRest = false;
    glassOpacity = glassTransform = '';
    const on = scrubbing();
    gallery.classList.toggle('deck', on);
    const inRow = on && wide.matches;
    gallery.classList.toggle('row', inRow);
    row.style.transform = '';
    for (const card of cards) card.removeAttribute('style');
    // in a row, one pixel of scrolling moves the cards one pixel
    range = inRow ? Math.max(0, row.scrollWidth - rail.clientWidth) : 0;
    travel = inRow ? range : innerHeight * CARD_STEP * (cards.length - 1);
    const run = on ? Math.round(innerHeight * (1 + HOLD[0] + HOLD[1]) + travel) : 0;
    gallery.style.height = on ? `${run}px` : '';
    gallery.style.marginTop = on ? `${-run}px` : '';
    hero.style.height = on ? `calc(700vh + ${run}px)` : '';
    if (on) return;
    root.classList.remove('glassing');
    for (const el of [glass, ...cards]) el.removeAttribute('style');
  }

  let gstate = { rise: 0, row: false, poses: null, gliding: false };
  function renderGallery(box = gallery.getBoundingClientRect()) {
    if (!gallery.classList.contains('deck')) {
      gstate = { rise: 0, row: false, poses: null, gliding: false };
      return;
    }
    const rise = clamp(1 - box.top / innerHeight); // 0: below the screen, 1: the glass is in place
    gstate = { rise, row: gallery.classList.contains('row'), poses: null, gliding: false };
    if (rise === 0) {
      if (atRest) return;
      atRest = true;
    } else {
      atRest = false;
    }
    root.classList.toggle('glassing', rise > .04);
    const opacity = String(span(rise, [0, .7]));
    const transform = `translateY(${(1 - rise) * 10}%) scale(${.9 + .1 * rise})`;
    if (opacity !== glassOpacity) glass.style.opacity = glassOpacity = opacity;
    if (transform !== glassTransform) glass.style.transform = glassTransform = transform;
    const m = clamp((-box.top - HOLD[0] * innerHeight) / Math.max(1, travel));
    if (gallery.classList.contains('row')) {
      row.style.opacity = span(rise, [.55, 1]);
      row.style.transform = `translate3d(${rowShift(m, range)}px, 0, 0)`;
      return;
    }
    row.style.opacity = '';
    const f = deckAt(m, cards.length);
    let moved = false; // the front card changed
    gstate.poses = [];
    cards.forEach((card, i) => {
      const c = cardPose(i, f);
      gstate.poses.push(c);
      card.style.transform = `translate(-50%, -50%) translate(${c.x}%, ${c.y}%) rotateX(${c.tip}deg) rotate(${c.turn}deg) scale(${c.scale})`;
      card.style.opacity = c.opacity * span(rise, [.55, 1]);
      card.style.zIndex = cards.length - i;
      card.style.setProperty('--text', c.text);
      if (card.classList.contains('front') !== c.front) moved = true;
      card.classList.toggle('front', c.front);
    });
    if (moved) playVideos();
  }

  // The statement: words light up one by one as the paragraph is scrolled through.
  // React owns these text nodes, so each one is remembered and put back by the cleanup.
  const split = [];
  function splitWords(node) {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        splitWords(child);
      } else if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/).map((part) => {
          if (!part.trim()) return document.createTextNode(part);
          const word = document.createElement('span');
          word.className = 'w';
          word.textContent = part;
          return word;
        });
        split.push([child, parts]);
        child.replaceWith(...parts);
      }
    }
  }
  const lit = statement.querySelector('.lit');
  splitWords(lit);
  const words = [...lit.querySelectorAll('.w')];

  let litNow = -1; // how many words are lit, so an unchanged count touches nothing
  function renderStatement(box) {
    // finish a little before the section unpins, so the full sentence can be read
    const count = litCount(progressOf(box.top, box.height, innerHeight) / .85, words.length);
    if (count === litNow) return;
    litNow = count;
    words.forEach((word, i) => word.classList.toggle('on', i < count));
  }

  function render(now) {
    queued = false;
    const dt = last === null ? STEP_MS : now - last;
    if (stats && last !== null && stats.dts.push(dt) > 5000) stats.dts.shift();
    last = null;
    // measure everything first: a measurement after a change makes the browser lay the page out again
    const max = root.scrollHeight - innerHeight;
    const progress = max > 0 ? clamp(scrollY / max) : 0;
    const layout = scrubbing() && {
      box: hero.getBoundingClientRect(), deck: deckRun(), w: canvas.clientWidth, viewH: canvas.clientHeight,
    };
    const galleryBox = layout && gallery.getBoundingClientRect();
    const statementBox = layout && statement.getBoundingClientRect();
    bar.style.transform = `scaleX(${progress})`;
    if (!layout) return;
    const owed = nextIntro(introDue, scrollY, document.hidden);
    introDue = owed.due;
    if (owed.start && !intro) {
      shown = null; // jump to the first picture instead of playing the rope backwards
      loop = null;
      beginIntro();
    }
    const gliding = renderHero(layout, dt);
    renderGallery(galleryBox);
    gstate.gliding = gliding;
    let glassBusy = false;
    try { glassBusy = galleryHook?.(gstate) === true; } catch (e) { galleryHook = null; console.warn(e); }
    renderStatement(statementBox);
    if (gliding || glassBusy) {
      last = now;
      schedule();
    }
  }

  // Sections fade up the first time they come into view.
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      seen.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const el of document.querySelectorAll('.reveal')) seen.observe(el);

  // card videos play only while in view, and never with reduced motion or Save-Data
  const videos = [...gallery.querySelectorAll('.thumb video')];
  const visible = new Set();
  const watch = new IntersectionObserver((entries) => {
    for (const entry of entries) entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target);
    playVideos();
  });
  for (const video of videos) watch.observe(video);
  function playVideos() {
    // the stacked deck hides all but the front card (opacity 0 still counts as in view), so only that one plays
    const stacked = gallery.classList.contains('deck') && !gallery.classList.contains('row');
    for (const video of videos) {
      if (visible.has(video) && !reduced.matches && !navigator.connection?.saveData
        && (!stacked || video.closest('li')?.classList.contains('front'))) video.play()?.catch(() => {}); // autoplay may be refused: the poster stays
      else video.pause();
    }
  }
  function setMode() {
    const on = !reduced.matches && !navigator.connection?.saveData;
    root.classList.toggle('scrub', on);
    shown = null;
    sizeGallery();
    playVideos(); // after sizeGallery: it sets the deck and row classes that playVideos reads
    measureMenu();
    if (on) {
      pump(currentSet());
    } else {
      endIntro();
      loop = null;
      resetHero();
    }
    schedule();
  }

  // Puts the hero's text back as the server sent it and frees the decoded pictures.
  function resetHero() {
    for (const block of blocks) block.removeAttribute('data-active');
    cta.classList.remove('on');
    root.classList.remove('roped');
    name.removeAttribute('style');
    role.removeAttribute('style');
    Object.values(sets).forEach(closeBitmaps);
  }

  // The button is invisible until the end of the hero, so bring the end into view on keyboard focus.
  listen(cta, 'focus', () => {
    if (!scrubbing() || (cta.classList.contains('on') && !root.classList.contains('glassing'))) return;
    shown = null;
    scrollTo({ top: hero.offsetTop + hero.offsetHeight - deckRun() - canvas.clientHeight, behavior: 'instant' });
  });

  const typed = new Set();
  // A card's code window types its text while the card is hovered, focused or tapped.
  function typeCode(card) {
    const code = card.querySelector('code');
    card.querySelector('.scroll').scrollTop = 0;
    // the text nodes and their full text, saved the first time
    if (!code.parts) {
      const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
      code.parts = [];
      while (walker.nextNode()) code.parts.push([walker.currentNode, walker.currentNode.textContent]);
      code.style.minHeight = `${code.offsetHeight}px`;
    }
    const show = (count) => {
      let left = count;
      for (const [node, text] of code.parts) {
        node.textContent = text.slice(0, Math.max(0, left));
        left -= text.length;
      }
      return left < 0; // true while some text is still hidden
    };
    cancelAnimationFrame(code.frame);
    typed.add(code);
    if (reduced.matches) return void show(Infinity);
    let start = null;
    const step = (now) => {
      start ??= now;
      const typing = show(Math.floor(((now - start) * TYPE_SPEED) / 1000));
      card.classList.toggle('typing', typing);
      if (typing) code.frame = requestAnimationFrame(step);
    };
    show(0);
    code.frame = requestAnimationFrame(step);
  }

  for (const card of cards) {
    let wait = 0;
    let open = false;
    const start = (delay) => {
      if (open) return;
      open = true;
      // a short wait, so cards passing under a resting pointer do not all start typing
      wait = later(() => typeCode(card), delay);
    };
    const stop = () => {
      if (card.matches(':hover') || card.matches(':focus-within')) return;
      open = false;
      clearTimeout(wait);
    };
    listen(card, 'pointerenter', () => start(140));
    listen(card, 'pointerleave', stop);
    listen(card, 'focusin', () => start(60));
    listen(card, 'focusout', () => later(stop));
  }

  // Keyboard users tabbing through the flashcards get the focused card brought to the front.
  listen(gallery, 'focusin', (event) => {
    // only for the keyboard: a mouse click or tap must not move the page
    if (!gallery.classList.contains('deck') || !event.target.matches(':focus-visible')) return;
    const card = event.target.closest('.cards > li');
    const i = cards.indexOf(card);
    const pin = gallery.querySelector('.pin');
    pin.scrollTop = pin.scrollLeft = rail.scrollTop = rail.scrollLeft = 0;
    let m = i / (cards.length - 1);
    if (i >= 0 && gallery.classList.contains('row')) {
      const centred = card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2;
      m = range > 0 ? clamp(centred / range) : 0;
    }
    // anything below the cards: the very end of the section
    const into = i < 0 ? gallery.offsetHeight - innerHeight : HOLD[0] * innerHeight + m * travel;
    scrollTo({ top: gallery.getBoundingClientRect().top + scrollY + into, behavior: 'instant' });
  });

  listen(window, 'scroll', schedule, { passive: true });
  listen(window, 'resize', () => {
    sizeGallery();
    measureMenu();
    schedule();
  });
  listen(window, 'hashchange', () => {
    endIntro();
    shown = null;
    schedule();
  });
  listen(reduced, 'change', setMode);
  listen(wide, 'change', setMode);
  listen(portrait, 'change', () => {
    endIntro();
    shown = null; // picture numbers differ between the two folders
    // the other folder's decoded pictures are no longer needed
    for (const set of Object.values(sets)) if (set.key !== setKey()) closeBitmaps(set);
    measureMenu();
    pump(currentSet());
    schedule();
  });
  function onLoad() {
    sizeGallery();
    measureMenu();
    // Switching modes changes section heights, so re-apply a menu jump, but only on a fresh visit:
    // reload and back must keep the restored scroll position.
    const fresh = performance.getEntriesByType('navigation')[0]?.type === 'navigate';
    if (fresh && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
    shown = null;
    schedule();
  }

  function cleanup() {
    dead = true;
    galleryWake = () => {};
    events.abort();
    seen.disconnect();
    cancelAnimationFrame(raf);
    for (const id of timers) clearTimeout(id);
    intro = loop = null;
    for (const code of typed) cancelAnimationFrame(code.frame);
    for (const card of cards) {
      const code = card.querySelector('code');
      if (code.parts) {
        for (const [node, text] of code.parts) node.textContent = text;
        code.removeAttribute('style');
        delete code.parts;
      }
      card.classList.remove('front', 'typing');
    }
    for (const [original, parts] of split) {
      parts[0].replaceWith(original);
      for (const part of parts.slice(1)) part.remove();
    }
    watch.disconnect();
    for (const video of videos) video.pause();
    for (const el of document.querySelectorAll('.reveal')) el.classList.remove('in');
    root.classList.remove('scrub', 'started', 'glassing');
    resetHero();
    gallery.classList.remove('deck', 'row');
    for (const el of [hero, gallery, glass, row, bar, ...cards]) el.removeAttribute('style');
    canvas.removeAttribute('width');
    canvas.removeAttribute('height');
  }

  galleryWake = schedule;
  listen(document, 'visibilitychange', schedule);
  setMode();
  startIntro();
  // the page may have finished loading before this ran
  if (document.readyState === 'complete') onLoad();
  else listen(window, 'load', onLoad);

  // release the held scroll pictures: after load + idle (setTimeout 1200 ms where requestIdleCallback is missing)...
  function release() {
    if (released) return;
    released = true;
    pump(currentSet());
  }
  const afterIdle = () => (window.requestIdleCallback ? requestIdleCallback(release, { timeout: 3000 }) : later(release, 1200));
  if (!released) {
    if (document.readyState === 'complete') afterIdle();
    else listen(window, 'load', afterIdle);
    // ...or on the first sign of a visitor, so the decode window is never starved when they scroll
    for (const type of ['scroll', 'wheel', 'touchstart', 'pointerdown', 'pointermove', 'keydown']) listen(window, type, release, { passive: true });
  }

  return cleanup;
}

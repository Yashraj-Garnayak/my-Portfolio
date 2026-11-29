// Set these to the number of images in frames/d/ and frames/m/.
const FRAMES = { d: 160, m: 80 };
// The opening: the bare bust rises, then headphones and glasses fall. Pictures in frames/intro/d/ and /m/.
const INTRO = { d: 49, m: 49 };
const RISE_MS = 1100;     // the bust and the gold circle rise from below the screen
const INTRO_HOLD = 200;   // milliseconds the bare bust holds before anything falls
const INTRO_WAIT = 5000;  // if nothing has started falling by then, skip to the first scroll picture
// The picture sequence that keeps the sphere moving at the end: frames/loop/d/ and /m/.
const LOOP = { d: 48, m: 48 };
const LOOP_FPS = 16;
const LOOP_FADE = 300;    // milliseconds to fade the loop out when scrolling back up
// The gold circle behind the bust. Fractions of the picture, measured by source/render.py
// (x of the picture width, r and floor of its height).
const CIRCLE = { d: { x: .573, r: .52, floor: 1 }, m: { x: .479, r: .31, floor: .762 } };
const CIRCLE_OUT = [.20, .30];        // scroll range in which it sinks; must end before ALPHA_UNTIL (render.py)
const ALPHA_LAST = { d: 58, m: 29 };  // how many scroll pictures are transparent (ALPHA_UNTIL in render.py)
const GOLD = '#ffc21a'; // same as --gold in styles.css
// The project flashcards: how much of the scroll each one gets, in screen heights.
const CARD_STEP = .65;
const TYPE_SPEED = 260; // characters a second in a card's code window
const BLOCKS = [['s1', 0, .18], ['s2', .25, .55], ['s3', .68, 1]];
const BG = '#07070a'; // same as --bg in styles.css and the backdrop in source/render.py

const clamp = (v) => Math.min(1, Math.max(0, v));
const progressOf = (top, height, viewH) => (height > viewH ? clamp(-top / (height - viewH)) : 0);
const frameAt = (p, n) => Math.round(clamp(p) * (n - 1));
const activeBlock = (p) => BLOCKS.find(([, from, to]) => p >= from && p <= to)?.[0] ?? null;
// Each paint closes part of the gap, so the animation glides instead of stepping with the scroll wheel.
const ease = (shown, target) => (Math.abs(target - shown) < .0008 ? target : shown + (target - shown) * .16);
// Same smoothstep as span() in source/render.py.
const span = (p, [a, b]) => {
  const t = clamp((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// ms since the rise began -> how much of the rise is left (1 to 0) and which intro picture to show, -1 once over.
const introAt = (ms, n) => {
  const falling = ms - RISE_MS - INTRO_HOLD;
  const i = falling < 0 ? 0 : 1 + Math.floor((falling * 24) / 1000);
  return { dy01: (1 - clamp(ms / RISE_MS)) ** 3, frame: i < n ? i : -1 };
};
// Position in the loop, in pictures: the whole part is the picture, the rest is the blend into the next.
const loopAt = (ms, n = LOOP.d) => ((ms * LOOP_FPS) / 1000) % n;
const litCount = (p, n) => Math.round(clamp(p) * n);
// Scroll through the deck (0 to 1) -> which card is in front; 2.5 is halfway from the third to the fourth.
// Each card rests for half of its stretch, so it can be read.
const deckAt = (g, n) => {
  const raw = clamp(g / .94) * (n - 1);
  const i = Math.floor(raw);
  return i + span(raw - i, [.25, .75]);
};
// Wide screens: how far the row of cards has moved left, for a scroll through it of 0 to 1.
const rowShift = (g, range) => 0 - clamp(g / .94) * Math.max(0, range);
// How a flashcard sits when the front of the deck is at f: waiting cards peek from behind, read cards fly off.
function cardPose(i, f) {
  const d = f - i;
  if (d > 0) {
    return { y: -d * 125, x: -d * 18, turn: -d * 10, tip: d * 24, scale: 1, opacity: clamp(1 - d * 1.25), text: clamp(1 - d * 1.6), front: d < .5 };
  }
  const k = -d;
  return { y: Math.min(k, 3) * 3.2, x: 0, turn: 0, tip: -Math.min(k, 1) * 10, scale: 1 - .06 * Math.min(k, 3),
    opacity: clamp(1 - .32 * k), text: clamp(1 - k * 1.9), front: k <= .5 };
}
// Portrait frames have the top of the bust 17% down. Crop less off the top, so it stays below the menu.
const portraitTop = (viewH, drawnH, menuH) => Math.min(0, Math.max((viewH - drawnH) / 2, menuH - .17 * drawnH));

// Where a W x H picture lands when it covers a w x viewH screen.
function pictureBox(w, viewH, W, H, isPortrait, menuBottom) {
  const scale = Math.max(w / W, viewH / H);
  const dw = W * scale;
  const dh = H * scale;
  return { x: (w - dw) / 2, y: isPortrait ? portraitTop(viewH, dh, menuBottom) : (viewH - dh) / 2, w: dw, h: dh };
}

// A fifth of the circle's diameter sits below the floor line, where it is clipped away.
function circleIn(C, box, viewH) {
  const r = C.r * box.h;
  const floor = Math.min(viewH, box.y + C.floor * box.h);
  return { r, cx: box.x + C.x * box.w, cy: floor - .6 * r, floor };
}
const circleDrop = (r, p) => 1.6 * r * span(p, CIRCLE_OUT);
// How far below its place the circle (and the bust) is drawn; at dy01 = 1 it is fully off the screen.
const riseDy = (dy01, viewH, { r, floor }) => dy01 * (viewH + Math.max(0, 1.6 * r - floor));

function loadOrder(n) {
  const order = new Set();
  for (const step of [16, 8, 4, 2, 1]) for (let i = 0; i < n; i += step) order.add(i);
  return [...order];
}

function nearestLoaded(i, loaded) {
  for (let d = 0; d <= Math.max(i, loaded.length); d++) {
    if (loaded[i - d]) return i - d;
    if (loaded[i + d]) return i + d;
  }
  return -1;
}

const root = document.documentElement;
const hero = document.getElementById('hero');
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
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
const sets = {}; // one per frame folder, so a missing file is only requested once
let queued = false;
let shown = null; // eased hero progress; null means jump straight to the target
let intro = null; // set while the opening is downloading or playing
let loop = null; // set while the end loop is playing or fading out

const scrubbing = () => root.classList.contains('scrub');
const setKey = () => (portrait.matches ? 'm' : 'd');
const schedule = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(render);
};

function currentSet() {
  const key = setKey();
  return (sets[key] ??= {
    key, loaded: [], queue: loadOrder(FRAMES[key]), busy: 0, found: false,
    loop: [], loopQueue: [...Array(LOOP[key]).keys()], loopBusy: 0, loopCount: 0,
  });
}

async function loadFrame(set, i) {
  const img = new Image();
  img.src = `frames/${set.key}/${String(i + 1).padStart(4, '0')}.webp`;
  set.busy++;
  try {
    await img.decode();
    set.loaded[i] = img;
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
  if (!scrubbing() || set !== currentSet()) return;
  // the first picture comes first, then the whole drop, then the rest of the scroll
  const limit = !set.found ? 1 : intro && !intro.ready ? 0 : 6;
  while (set.busy < limit && set.queue.length) loadFrame(set, set.queue.shift());
}

async function loadLoopFrame(set, i) {
  const img = new Image();
  img.src = `frames/loop/${set.key}/${String(i + 1).padStart(4, '0')}.webp`;
  set.loopBusy++;
  try {
    await img.decode();
    set.loop[i] = img;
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
  if (!scrubbing() || set !== currentSet()) return;
  while (set.loopBusy < 3 && set.loopQueue.length) loadLoopFrame(set, set.loopQueue.shift());
}

function endIntro() {
  if (!intro) return;
  intro = null;
  pump(currentSet());
  schedule();
}

function startIntro() {
  if (!scrubbing() || scrollY > 4 || (location.hash && location.hash !== '#hero')) return;
  const run = (intro = { key: setKey(), images: [], ready: false, start: null, falling: false });
  const pictures = Array.from({ length: INTRO[run.key] }, async (_, i) => {
    const img = new Image();
    img.src = `frames/intro/${run.key}/${String(i + 1).padStart(4, '0')}.webp`;
    await img.decode();
    run.images[i] = img;
    if (i === 0) schedule();
  });
  Promise.all(pictures).then(() => {
    run.ready = true;
    pump(currentSet());
    schedule();
  }, () => {
    if (intro === run) endIntro();
  });
  setTimeout(() => {
    if (intro === run && !run.falling) endIntro();
  }, INTRO_WAIT);
}

// Draws one picture. With circleP (the scroll position) the gold circle goes behind it; dy01 is the rise.
function drawCover(img, w, h, circleP = null, dy01 = 0) {
  const menu = portrait.matches ? header.getBoundingClientRect().bottom : 0;
  const box = pictureBox(w, h, img.naturalWidth, img.naturalHeight, portrait.matches, menu);
  const circle = circleIn(CIRCLE[setKey()], box, h);
  const dy = riseDy(dy01, h, circle);
  if (circleP !== null) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, circle.floor + dy);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(circle.cx, circle.cy + dy + circleDrop(circle.r, circleP), circle.r, 0, 2 * Math.PI);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.restore();
  }
  ctx.drawImage(img, box.x, box.y + dy, box.w, box.h);
}

// The sphere keeps moving at the end of the scroll. Draws over the last scroll picture.
function renderLoop(set, atEnd, w, h) {
  const now = performance.now();
  if (loop && loop.key !== set.key) loop = null;
  if (atEnd && set.loopCount === LOOP[set.key]) {
    if (!loop || loop.left !== null) loop = { key: set.key, start: now, left: null };
  } else if (loop) {
    loop.left ??= now;
  }
  if (!loop) return;
  const alpha = loop.left === null ? 1 : 1 - (now - loop.left) / LOOP_FADE;
  if (alpha <= 0) {
    loop = null;
    return;
  }
  const n = LOOP[set.key];
  const at = loopAt(now - loop.start, n);
  const k = Math.floor(at);
  ctx.globalAlpha = alpha;
  drawCover(set.loop[k], w, h);
  ctx.globalAlpha = alpha * (at - k);
  drawCover(set.loop[(k + 1) % n], w, h);
  ctx.globalAlpha = 1;
}

// Returns true while the eased picture is still catching up with the scroll position.
function renderHero() {
  const box = hero.getBoundingClientRect();
  const viewH = canvas.clientHeight;
  const target = progressOf(box.top, box.height - deckRun(), viewH);
  shown = shown === null || box.bottom <= 0 ? target : ease(shown, target);
  const p = shown;
  const active = activeBlock(p);
  for (const block of blocks) block.toggleAttribute('data-active', block.id === active);
  cta.classList.toggle('on', p >= .92);
  root.classList.toggle('started', p > .02);
  root.classList.toggle('circled', p < .28); // narrower text wash while the gold circle shows
  // scrolling, or turning the phone, skips the drop
  if (intro && (target > .005 || intro.key !== setKey())) endIntro();
  if (box.bottom <= 0) {
    loop = null;
    return false;
  }

  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(viewH * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(viewH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, viewH);
  const set = currentSet();
  if (intro) {
    // nothing is drawn until the bare bust is there, so the circle never appears ahead of it
    if (!intro.images[0]) return false;
    const now = performance.now();
    intro.start ??= now;
    const ready = intro.ready && Boolean(set.loaded[0]);
    // risen but still downloading: hold the clock at the end of the rise
    if (!ready && now - intro.start > RISE_MS) intro.start = now - RISE_MS;
    const { dy01, frame } = introAt(now - intro.start, INTRO[intro.key]);
    if (frame >= 0) {
      intro.falling ||= frame > 0;
      drawCover(intro.images[frame], w, viewH, p, dy01);
      return ready || dy01 > 0;
    }
    endIntro();
  }
  const near = nearestLoaded(frameAt(p, FRAMES[set.key]), set.loaded);
  if (near >= 0) drawCover(set.loaded[near], w, viewH, set.found && near < ALPHA_LAST[set.key] ? p : null);
  if (p >= .75 && !set.queue.length && !set.busy) pumpLoop(set);
  renderLoop(set, p >= .998 && target >= .998, w, viewH);
  return shown !== target || loop !== null;
}

// The projects: a glass screen rises in front of the moving sphere, then the cards come one at a time.
// The section lies over the end of the hero, so the hero's picture stays behind the glass.
const deckRun = () => (gallery.classList.contains('deck') ? gallery.offsetHeight : 0);

function sizeGallery() {
  const on = scrubbing();
  gallery.classList.toggle('deck', on);
  const inRow = on && wide.matches;
  gallery.classList.toggle('row', inRow);
  row.style.transform = '';
  for (const card of cards) card.removeAttribute('style');
  // in a row, one pixel of scrolling moves the cards one pixel
  const travel = inRow ? Math.max(0, row.scrollWidth - rail.clientWidth) : innerHeight * CARD_STEP * (cards.length - 1);
  const run = on ? Math.round(innerHeight * 1.35 + travel) : 0;
  gallery.style.height = on ? `${run}px` : '';
  gallery.style.marginTop = on ? `${-run}px` : '';
  hero.style.height = on ? `calc(700vh + ${run}px)` : '';
  if (on) return;
  root.classList.remove('glassing');
  for (const el of [glass, ...cards]) el.removeAttribute('style');
}

function renderGallery() {
  if (!gallery.classList.contains('deck')) return;
  const box = gallery.getBoundingClientRect();
  const rise = clamp(1 - box.top / innerHeight); // 0: below the screen, 1: the glass is in place
  root.classList.toggle('glassing', rise > .04);
  glass.style.opacity = span(rise, [0, .7]);
  glass.style.transform = `translateY(${(1 - rise) * 10}%) scale(${.9 + .1 * rise})`;
  const g = progressOf(box.top, box.height, innerHeight);
  if (gallery.classList.contains('row')) {
    row.style.opacity = span(rise, [.55, 1]);
    row.style.transform = `translate3d(${rowShift(g, row.scrollWidth - rail.clientWidth)}px, 0, 0)`;
    return;
  }
  row.style.opacity = '';
  const f = deckAt(g, cards.length);
  cards.forEach((card, i) => {
    const c = cardPose(i, f);
    card.style.transform = `translate(-50%, -50%) translate(${c.x}%, ${c.y}%) rotateX(${c.tip}deg) rotate(${c.turn}deg) scale(${c.scale})`;
    card.style.opacity = c.opacity * span(rise, [.55, 1]);
    card.style.zIndex = cards.length - i;
    card.style.setProperty('--text', c.text);
    card.classList.toggle('front', c.front);
  });
}

// The statement: words light up one by one as the paragraph is scrolled through.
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
      child.replaceWith(...parts);
    }
  }
}
const lit = statement.querySelector('.lit');
splitWords(lit);
const words = [...lit.querySelectorAll('.w')];

function renderStatement() {
  const box = statement.getBoundingClientRect();
  // finish a little before the section unpins, so the full sentence can be read
  const count = litCount(progressOf(box.top, box.height, innerHeight) / .85, words.length);
  words.forEach((word, i) => word.classList.toggle('on', i < count));
}

function render() {
  queued = false;
  const max = root.scrollHeight - innerHeight;
  bar.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max) : 0})`;
  if (!scrubbing()) return;
  const gliding = renderHero();
  renderGallery();
  renderStatement();
  if (gliding) schedule();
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

function setMode() {
  const on = !reduced.matches && !navigator.connection?.saveData;
  root.classList.toggle('scrub', on);
  shown = null;
  sizeGallery();
  if (on) {
    pump(currentSet());
  } else {
    endIntro();
    loop = null;
    for (const block of blocks) block.removeAttribute('data-active');
  }
  schedule();
}

// The button is invisible until the end of the hero, so bring the end into view on keyboard focus.
cta.addEventListener('focus', () => {
  if (!scrubbing() || cta.classList.contains('on')) return;
  shown = null;
  scrollTo({ top: hero.offsetTop + hero.offsetHeight - deckRun() - canvas.clientHeight, behavior: 'instant' });
});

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
    wait = setTimeout(() => typeCode(card), delay);
  };
  const stop = () => {
    if (card.matches(':hover') || card.matches(':focus-within')) return;
    open = false;
    clearTimeout(wait);
  };
  card.addEventListener('pointerenter', () => start(140));
  card.addEventListener('pointerleave', stop);
  card.addEventListener('focusin', () => start(60));
  card.addEventListener('focusout', () => setTimeout(stop));
}

// Keyboard users tabbing through the flashcards get the focused card brought to the front.
gallery.addEventListener('focusin', (event) => {
  // only for the keyboard: a mouse click or tap must not move the page
  if (!gallery.classList.contains('deck') || !event.target.matches(':focus-visible')) return;
  const card = event.target.closest('.cards > li');
  const i = cards.indexOf(card);
  const pin = gallery.querySelector('.pin');
  pin.scrollTop = pin.scrollLeft = rail.scrollTop = rail.scrollLeft = 0;
  let g = i < 0 ? 1 : (i / (cards.length - 1)) * .94; // anything below the cards: their end
  if (i >= 0 && gallery.classList.contains('row')) {
    const range = row.scrollWidth - rail.clientWidth;
    const centred = card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2;
    g = range > 0 ? clamp(centred / range) * .94 : 0;
  }
  scrollTo({ top: gallery.getBoundingClientRect().top + scrollY + g * (gallery.offsetHeight - innerHeight), behavior: 'instant' });
});

addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', () => {
  sizeGallery();
  schedule();
});
addEventListener('hashchange', () => {
  endIntro();
  shown = null;
  schedule();
});
reduced.addEventListener('change', setMode);
wide.addEventListener('change', setMode);
portrait.addEventListener('change', () => {
  endIntro();
  pump(currentSet());
  schedule();
});
addEventListener('load', () => {
  sizeGallery();
  // Switching modes changes section heights, so re-apply a menu jump, but only on a fresh visit:
  // reload and back must keep the restored scroll position.
  const fresh = performance.getEntriesByType('navigation')[0]?.type === 'navigate';
  if (fresh && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  shown = null;
  schedule();
});

function selfCheck() {
  console.assert(frameAt(0, 160) === 0 && frameAt(1, 160) === 159, 'frame ends');
  console.assert(frameAt(-1, 160) === 0 && frameAt(2, 160) === 159, 'frame clamp');
  console.assert(progressOf(0, 6000, 1000) === 0 && progressOf(-5000, 6000, 1000) === 1, 'progress ends');
  console.assert(progressOf(0, 500, 1000) === 0, 'short hero');
  console.assert(activeBlock(0) === 's1' && activeBlock(.4) === 's2' && activeBlock(.6) === null && activeBlock(1) === 's3', 'blocks');
  console.assert(ease(0, 1) > 0 && ease(0, 1) < 1 && ease(.9999, 1) === 1, 'easing');
  console.assert(INTRO.d === 49 && INTRO.m === 49, 'intro length');
  console.assert([0, RISE_MS / 2, RISE_MS].every((ms) => introAt(ms, 49).frame === 0), 'bare bust while rising');
  console.assert(introAt(RISE_MS + INTRO_HOLD + 42, 49).frame === 2 && introAt(RISE_MS + INTRO_HOLD + 1999, 49).frame === 48 && introAt(RISE_MS + INTRO_HOLD + 2001, 49).frame === -1, 'falls timing');
  for (const [key, w, h, W, H, tall] of [['d', 1600, 900, 1600, 900, false], ['m', 375, 812, 720, 1280, true]]) {
    const c = circleIn(CIRCLE[key], pictureBox(w, h, W, H, tall, 127), h);
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    console.assert(near(c.cy + c.r, c.floor + .4 * c.r) && near(c.floor - (c.cy - c.r), 1.6 * c.r), `circle on the floor ${key}`);
    console.assert(circleDrop(c.r, .2) === 0 && near(circleDrop(c.r, .3), 1.6 * c.r), `circle sinks ${key}`);
    console.assert(c.cy - c.r + riseDy(introAt(0, 49).dy01, h, c) >= h - 1e-6 && riseDy(introAt(RISE_MS, 49).dy01, h, c) === 0, `rise ${key}`);
  }
  console.assert(CIRCLE_OUT[1] <= .31, 'circle gone before the pictures turn opaque');
  console.assert(loopAt(0) === 0 && loopAt(48000 / 16) === 0 && Math.floor(loopAt(48000 / 16 - 1)) === 47, 'loop wraps');
  console.assert(litCount(0, 20) === 0 && litCount(.5, 20) === 10 && litCount(9, 20) === 20, 'word reveal');
  console.assert(deckAt(0, 7) === 0 && deckAt(1, 7) === 6 && Math.abs(deckAt((3 / 6) * .94, 7) - 3) < 1e-9, 'deck ends and rests');
  console.assert([...Array(100).keys()].every((k) => deckAt((k + 1) / 100, 7) >= deckAt(k / 100, 7)), 'deck only moves forward');
  console.assert(rowShift(0, 2000) === 0 && rowShift(1, 2000) === -2000 && rowShift(.47, 2000) === -1000 && rowShift(1, -5) === 0, 'card row');
  console.assert(cardPose(2, 2).opacity === 1 && cardPose(2, 2).front && cardPose(2, 3).opacity === 0 && cardPose(3, 2).text === 0, 'card poses');
  console.assert(new Set(loadOrder(160)).size === 160 && loadOrder(160)[1] === 16, 'load order');
  console.assert(nearestLoaded(5, []) === -1 && nearestLoaded(5, { 0: 1, 16: 1, length: 17 }) === 0, 'nearest');
  console.assert(portraitTop(812, 812, 127) === 0 && Math.round(portraitTop(1000, 1400, 142)) === -96 && portraitTop(1000, 1400, 0) === -200, 'portrait clears menu');
}

selfCheck();
setMode();
startIntro();

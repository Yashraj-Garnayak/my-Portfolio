// Set these to the number of images in frames/d/ and frames/m/.
const FRAMES = { d: 160, m: 80 };
// The glasses drop that plays once when the page is opened: pictures in frames/intro/d/ and /m/.
const INTRO = { d: 24, m: 31 };
const INTRO_HOLD = 350;   // milliseconds the bare face shows before the glasses move
const INTRO_WAIT = 4000;  // if the drop is not ready by then, skip it and show the glasses on
const BLOCKS = [['s1', 0, .18], ['s2', .25, .55], ['s3', .68, 1]];
const BG = '#07070a'; // same as --bg in styles.css and the backdrop in source/render.py

const clamp = (v) => Math.min(1, Math.max(0, v));
const progressOf = (top, height, viewH) => (height > viewH ? clamp(-top / (height - viewH)) : 0);
const frameAt = (p, n) => Math.round(clamp(p) * (n - 1));
const activeBlock = (p) => BLOCKS.find(([, from, to]) => p >= from && p <= to)?.[0] ?? null;
// Each paint closes part of the gap, so the animation glides instead of stepping with the scroll wheel.
const ease = (shown, target) => (Math.abs(target - shown) < .0008 ? target : shown + (target - shown) * .16);
// Which drop picture to show this long after the start, or -1 once the drop is over.
const introFrame = (ms, n) => {
  const i = ms < INTRO_HOLD ? 0 : 1 + Math.floor(((ms - INTRO_HOLD) * 24) / 1000);
  return i < n ? i : -1;
};
const litCount = (p, n) => Math.round(clamp(p) * n);
const trackShift = (p, trackW, viewW) => 0 - clamp(p) * Math.max(0, trackW - viewW);
// Portrait frames have the top of the bust 17% down. Crop less off the top, so it stays below the menu.
const portraitTop = (viewH, drawnH, menuH) => Math.min(0, Math.max((viewH - drawnH) / 2, menuH - .17 * drawnH));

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
const track = gallery.querySelector('.cards');
const statement = document.querySelector('.statement');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = matchMedia('(orientation: portrait)');
const wide = matchMedia('(min-width: 900px) and (min-height: 560px) and (orientation: landscape)');
const sets = {}; // one per frame folder, so a missing file is only requested once
let queued = false;
let shown = null; // eased hero progress; null means jump straight to the target
let intro = null; // set while the glasses drop is downloading or playing

const scrubbing = () => root.classList.contains('scrub');
const setKey = () => (portrait.matches ? 'm' : 'd');
const schedule = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(render);
};

function currentSet() {
  const key = setKey();
  return (sets[key] ??= { key, loaded: [], queue: loadOrder(FRAMES[key]), busy: 0, found: false });
}

async function loadFrame(set, i) {
  const img = new Image();
  img.src = `frames/${set.key}/${String(i + 1).padStart(4, '0')}.jpg`;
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

function endIntro() {
  if (!intro) return;
  intro = null;
  pump(currentSet());
  schedule();
}

function startIntro() {
  if (!scrubbing() || scrollY > 4) return;
  const run = (intro = { key: setKey(), images: [], ready: false, start: null });
  const pictures = Array.from({ length: INTRO[run.key] }, async (_, i) => {
    const img = new Image();
    img.src = `frames/intro/${run.key}/${String(i + 1).padStart(4, '0')}.jpg`;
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
    if (intro === run && run.start === null) endIntro();
  }, INTRO_WAIT);
}

function drawCover(img, w, h) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const y = portrait.matches ? portraitTop(h, dh, header.getBoundingClientRect().bottom) : (h - dh) / 2;
  ctx.drawImage(img, (w - dw) / 2, y, dw, dh);
}

// Returns true while the eased picture is still catching up with the scroll position.
function renderHero() {
  const box = hero.getBoundingClientRect();
  const viewH = canvas.clientHeight;
  const target = progressOf(box.top, box.height, viewH);
  shown = shown === null || box.bottom <= 0 ? target : ease(shown, target);
  const p = shown;
  const active = activeBlock(p);
  for (const block of blocks) block.toggleAttribute('data-active', block.id === active);
  cta.classList.toggle('on', p >= .92);
  root.classList.toggle('started', p > .02);
  // scrolling, or turning the phone, skips the drop
  if (intro && (target > .005 || intro.key !== setKey())) endIntro();
  if (box.bottom <= 0) return false;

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
    if (!intro.ready || !set.loaded[0]) {
      // keep the bare face: showing the finished picture first would put the glasses on early
      if (intro.images[0]) drawCover(intro.images[0], w, viewH);
      return false;
    }
    intro.start ??= performance.now();
    const i = introFrame(performance.now() - intro.start, INTRO[intro.key]);
    if (i >= 0) {
      drawCover(intro.images[i], w, viewH);
      return true;
    }
    endIntro();
  }
  const near = nearestLoaded(frameAt(p, FRAMES[set.key]), set.loaded);
  if (near >= 0) drawCover(set.loaded[near], w, viewH);
  return shown !== target;
}

// The pinned gallery: vertical scrolling moves the project cards sideways.
function sizeGallery() {
  const on = scrubbing() && wide.matches;
  gallery.classList.toggle('pinned', on);
  track.style.transform = '';
  gallery.style.height = on ? `${innerHeight + Math.max(0, track.scrollWidth - track.clientWidth)}px` : '';
}

function renderGallery() {
  if (!gallery.classList.contains('pinned')) return;
  const box = gallery.getBoundingClientRect();
  const p = progressOf(box.top, box.height, innerHeight);
  track.style.transform = `translate3d(${trackShift(p, track.scrollWidth, track.clientWidth)}px, 0, 0)`;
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
    for (const block of blocks) block.removeAttribute('data-active');
  }
  schedule();
}

// The button is invisible until the end of the hero, so bring the end into view on keyboard focus.
cta.addEventListener('focus', () => {
  if (!scrubbing() || cta.classList.contains('on')) return;
  shown = null;
  scrollTo({ top: hero.offsetTop + hero.offsetHeight - canvas.clientHeight, behavior: 'instant' });
});

// Keyboard users tabbing through the pinned gallery get the focused card scrolled into view.
gallery.addEventListener('focusin', (event) => {
  if (!gallery.classList.contains('pinned')) return;
  const card = event.target.closest('li');
  const range = track.scrollWidth - track.clientWidth;
  if (!card || range <= 0) return;
  const p = clamp((card.offsetLeft - track.firstElementChild.offsetLeft) / range);
  gallery.querySelector('.pin').scrollLeft = 0;
  track.scrollLeft = 0;
  scrollTo({ top: gallery.offsetTop + p * (gallery.offsetHeight - innerHeight), behavior: 'instant' });
});

addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', () => {
  sizeGallery();
  schedule();
});
addEventListener('hashchange', () => {
  shown = null;
  schedule();
});
reduced.addEventListener('change', setMode);
wide.addEventListener('change', setMode);
portrait.addEventListener('change', () => {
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
  console.assert(introFrame(0, 24) === 0 && introFrame(INTRO_HOLD + 42, 24) === 2 && introFrame(1e9, 24) === -1, 'glasses drop timing');
  console.assert(litCount(0, 20) === 0 && litCount(.5, 20) === 10 && litCount(9, 20) === 20, 'word reveal');
  console.assert(trackShift(0, 3000, 1000) === 0 && trackShift(1, 3000, 1000) === -2000 && trackShift(1, 500, 1000) === 0, 'gallery');
  console.assert(new Set(loadOrder(160)).size === 160 && loadOrder(160)[1] === 16, 'load order');
  console.assert(nearestLoaded(5, []) === -1 && nearestLoaded(5, { 0: 1, 16: 1, length: 17 }) === 0, 'nearest');
  console.assert(portraitTop(812, 812, 127) === 0 && Math.round(portraitTop(1000, 1400, 142)) === -96 && portraitTop(1000, 1400, 0) === -200, 'portrait clears menu');
}

selfCheck();
setMode();
startIntro();

'use client';
import { useEffect, useRef, useState } from 'react';

const DEFAULTS = {
  'panel-bevel': 28, 'panel-refract': 18, 'panel-ca': .06, 'panel-frost': 0,
  'card-bevel': 18, 'card-refract': 12, 'card-ca': .05, 'card-frost': 1.5,
  'panel-tint': 0, 'card-tint': 0, fresnel: .35, spec: .55, 'text-cap': .10, 'radius-panel': 44, 'radius-card': 32,
};
const MAX_PIXELS = 2.4e6;
// every reason to leave the page without the WebGL layer; a change in any of them re-checks
const OFF = ['(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'];

function readMaterial(work) {
  const cs = getComputedStyle(work);
  const v = (k) => { const n = parseFloat(cs.getPropertyValue(`--lg-${k}`)); return Number.isFinite(n) ? n : DEFAULTS[k]; };
  const part = (p) => ({ bevel: v(`${p}-bevel`), refract: v(`${p}-refract`), ca: v(`${p}-ca`), frost: v(`${p}-frost`) });
  return {
    panel: { ...part('panel'), tint: v('panel-tint') }, card: { ...part('card'), tint: v('card-tint') },
    fresnel: v('fresnel'), spec: v('spec'), textCap: v('text-cap'),
    radius: { panel: v('radius-panel'), card: v('radius-card') }, squircle: CSS.supports('corner-shape', 'squircle') ? 1 : 0,
  };
}

// The Liquid Glass layer for #work: one canvas under the glass panel and cards. Loads nothing until the page is
// idle and the visitor is near the section; any failure leaves the CSS glass in place (html.lglass is never set).
export default function WorkGlass() {
  const ref = useRef(null);
  const kick = useRef(null);
  const [gen, setGen] = useState(0); // a new canvas element after each teardown: a lost WebGL context cannot be reused

  useEffect(() => {
    const html = document.documentElement;
    const work = document.getElementById('work');
    if (!work) return undefined;
    const mqs = OFF.map((q) => matchMedia(q));
    let ready = false;
    let near = false;
    let run = null; // { stop } while running
    let token = 0; // invalidates a start whose imports are still loading
    let gone = false;
    let failed = false; // no WebGL2 or too many lost contexts: stop trying, so a broken GPU never recompiles during scroll
    let losses = 0;

    const allowed = () => !mqs.some((m) => m.matches) && !navigator.connection?.saveData
      && html.classList.contains('scrub') && work.classList.contains('deck');

    function stop() {
      token++;
      if (!run) return;
      const r = run;
      run = null;
      html.classList.remove('lglass');
      r.stop();
      if (!gone) setGen((g) => g + 1);
    }

    async function start() {
      const mine = ++token;
      const pin = work.querySelector('.pin');
      const stage = document.querySelector('.stage');
      const panelEl = work.querySelector('.glass');
      const cardEls = [...work.querySelectorAll('.cards > li')];
      if (!pin || !stage || !panelEl || !cardEls.length) return;
      const [gl, motion, engine] = await Promise.all([
        import('@/lib/glass-gl.js'), import('@/lib/glass-motion.js'), import('@/lib/hero-engine.js'),
      ]);
      if (mine !== token || gone) return;
      const canvas = ref.current; // read after the await: React may have swapped it meanwhile
      if (!canvas || canvas.dataset.used) return;
      canvas.dataset.used = '1';
      const coarse = matchMedia('(pointer: coarse)').matches;
      const baseDpr = () => Math.min(devicePixelRatio || 1, coarse || innerWidth < 760 ? 1 : 1.5);
      const dprFor = (w, h) => Math.min(baseDpr(), Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
      const glass = gl.createGlass(canvas, { dpr: baseDpr(), quality: coarse ? 0 : 1 });
      if (!glass) { failed = true; return; }
      let ro;
      let endMotion;
      const onLost = (e) => { e.preventDefault(); if (++losses > 2) failed = true; fail(); };
      run = {
        stop() {
          endMotion?.();
          ro?.disconnect();
          canvas.removeEventListener('webglcontextlost', onLost);
          glass.destroy();
        },
      };

      let lit = false;
      const fail = () => queueMicrotask(stop);
      const draw = glass.draw.bind(glass);
      glass.draw = (frame) => {
        draw(frame);
        if (glass.lost) { if (++losses > 2) failed = true; return fail(); }
        if (!lit) { lit = true; html.classList.add('lglass'); }
      };
      const size = () => {
        const { width, height } = pin.getBoundingClientRect();
        glass.setMaterial(readMaterial(work));
        glass.resize(width, height, dprFor(width, height));
        engine.wakeGallery(); // a resize clears the canvas: redraw now
      };
      size();
      ro = new ResizeObserver(size);
      ro.observe(pin);
      canvas.addEventListener('webglcontextlost', onLost);
      endMotion = motion.startGlassMotion({
        glass, pin, stage, panelEl, cards: cardEls, setHook: engine.setGalleryHook, wake: engine.wakeGallery,
      });
    }

    const check = () => {
      if (gone) return;
      if (ready && near && !failed && allowed()) { if (!run) start().catch(() => { failed = true; stop(); }); } else if (run) stop();
    };

    kick.current = check;
    for (const m of mqs) m.addEventListener('change', check);
    // the engine toggles html.scrub and #work.deck on resize and mode changes
    const mo = new MutationObserver(check);
    mo.observe(html, { attributes: true, attributeFilter: ['class'] });
    mo.observe(work, { attributes: true, attributeFilter: ['class'] });

    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { near = true; io.disconnect(); check(); }
    }, { rootMargin: '0px 0px 150% 0px' });
    io.observe(work);

    // never at page top: only after load and an idle moment
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(() => { ready = true; check(); }) : setTimeout(() => { ready = true; check(); }, 200));
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });

    return () => {
      gone = true;
      window.removeEventListener('load', idle);
      for (const m of mqs) m.removeEventListener('change', check);
      mo.disconnect();
      io.disconnect();
      stop();
    };
  }, []);

  useEffect(() => kick.current?.(), [gen]); // a fresh canvas after a teardown: try again if allowed

  return <canvas key={gen} ref={ref} className="lg-canvas" aria-hidden="true" />;
}

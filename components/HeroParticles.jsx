'use client';
import { useEffect, useState } from 'react';
import site from '../content/site.json';
import { sampleGrid, buildHash, pushFrom, springStep } from '../lib/letter-particles.js';
import '../app/particles.css';

const COLORS = ['#00ff41', '#ffffff'], TRAIL = 14, ALPHAS = [0.3, 0.5, 0.75, 1], MQ = '(hover: hover) and (pointer: fine) and (min-width: 600px) and (orientation: landscape) and (prefers-reduced-motion: no-preference)';
const LETTERS = [...new Set((site.name + site.role).toUpperCase().replace(/[^A-Z]/g, ''))].join('');

// Synthesized techno/metal hit (no audio files): inharmonic square partials through a bandpass + a low kick thump.
// The AudioContext is created in the toggle's click handler, because browsers only allow sound after a click.
let audio = null, lastPing = 0;
const NOTES = [55, 65.4, 73.4, 82.4, 98, 110]; // low minor-pentatonic roots
function ping(hit) {
  if (!audio || audio.state !== 'running' || !hit) return;
  const t = audio.currentTime; if (t - lastPing < 0.09) return; lastPing = t;
  const vol = Math.min(0.12, 0.03 + hit / 4000), g = audio.createGain(), f = audio.createBiquadFilter();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28); g.connect(audio.destination);
  f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 2200; f.Q.value = 6; f.connect(g);
  const base = NOTES[Math.floor(Math.random() * NOTES.length)] * 4;
  for (const r of [1, 1.51, 2.76, 4.1]) { const o = audio.createOscillator(); o.type = 'square'; o.frequency.value = base * r; o.connect(f); o.start(t); o.stop(t + 0.3); }
  const k = audio.createOscillator(), kg = audio.createGain();
  k.frequency.setValueAtTime(130, t); k.frequency.exponentialRampToValueAtTime(40, t + 0.15);
  kg.gain.setValueAtTime(vol * 1.5, t); kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  k.connect(kg); kg.connect(audio.destination); k.start(t); k.stop(t + 0.18);
}

export default function HeroParticles() {
  const [ok, setOk] = useState(false);
  const [on, setOn] = useState(false);
  const [away, setAway] = useState(false);

  useEffect(() => {
    const mq = matchMedia(MQ), sync = () => setOk(mq.matches);
    sync(); mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const src = document.getElementById('c');
    if (!ok || !src) return;
    const stage = src.parentNode, root = document.documentElement;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(stage);
    if (!on) return () => io.disconnect();

    const lite = innerWidth <= 1100 || (navigator.hardwareConcurrency || 8) <= 4;
    const base = lite ? 8 : 6, gstep = base * 1.29, cap = lite ? 2700 : 5400; // grid 1.29x wider = 40% fewer letters; glyph size stays tied to base
    const cv = document.createElement('canvas'); cv.className = 'hp-canvas'; cv.setAttribute('aria-hidden', 'true');
    src.after(cv);
    const ctx = cv.getContext('2d'), off = document.createElement('canvas'), octx = off.getContext('2d', { willReadFrequently: true });
    const mask = document.createElement('canvas');
    let step = base, s = null, n = 0, atlas = null, cell = 0, dpr = 1, W = 0, H = 0, raf = 0, ptr = null, tick = 0, vis = true, letter = null, prevSum = -1, builtSum = -2, spd = null, ph = null, rainRows = 0;

    const buildAtlas = () => {
      cell = Math.ceil(base * 1.7 * dpr);
      atlas = document.createElement('canvas'); atlas.width = cell * LETTERS.length; atlas.height = cell * 8;
      const a = atlas.getContext('2d'); a.font = `700 ${Math.round(base * 1.04 * dpr)}px sans-serif`; a.textAlign = 'center'; a.textBaseline = 'middle';
      for (let c = 0; c < 2; c++) for (let l = 0; l < 4; l++) for (let i = 0; i < LETTERS.length; i++) {
        a.globalAlpha = ALPHAS[l]; a.fillStyle = COLORS[c]; a.fillText(LETTERS[i], i * cell + cell / 2, (c * 4 + l) * cell + cell / 2);
      }
    };
    // Matrix rain: each column has a bright white head falling top to bottom with a green tail; the rest stays dim green
    const draw = (t = 0) => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(mask, 0, 0); // opaque cells hide the name between letters
      const total = rainRows + TRAIL, flick = Math.floor(t / 90), L = LETTERS.length;
      for (let i = 0; i < n; i++) {
        const cx = s.cx[i], d = ((t / 1000) * spd[cx] + ph[cx]) % total - s.cy[i];
        let c = s.wh[i], l = s.row[i] > 1 ? 1 : 0, li = letter[i]; // c: 0 green, 1 white (a fixed random 20%)
        if (d >= 0 && d < TRAIL) { l = d < 1 ? 3 : 3 - Math.min(2, Math.floor(d / 5)); li = (li + flick) % L; }
        const x = Math.round((s.x[i] - cell / 2 / dpr) * dpr), y = Math.round((s.y[i] - cell / 2 / dpr) * dpr);
        ctx.drawImage(atlas, li * cell, (c * 4 + l) * cell, cell, cell, x, y, cell, cell);
      }
    };
    let last = 0;
    const frame = (now = 0) => {
      raf = 0;
      if (!vis || root.classList.contains('glassing')) return; // resumes via wake()
      raf = requestAnimationFrame(frame); // the rain keeps falling while the mode is on and visible
      if (now - last < 33) return; last = now; // about 30 fps is enough for rain
      if (ptr) { ping(pushFrom(s, buildHash(s.x, s.y, n, 40, W, H), ptr.x, ptr.y, 260, 10)); ptr = null; } // wide push, only on pointer movement
      springStep(s, n, 0.012, 0.95); // soft spring and high damping: slow, long scatter and return
      draw(now);
    };
    const wake = () => { if (!raf && s) raf = requestAnimationFrame(frame); };

    const grab = (st) => {
      const gw = Math.max(1, Math.round(W / st)), gh = Math.max(1, Math.round(H / st));
      off.width = gw; off.height = gh; // resizing clears it
      const o = src.getBoundingClientRect();
      const text = (el) => { // paint the DOM text (name behind the sculpture, role over it) as white so it becomes letters too
        if (!el) return;
        const cs = getComputedStyle(el), up = cs.textTransform === 'uppercase';
        octx.setTransform(gw / W, 0, 0, gh / H, 0, 0); octx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        octx.fillStyle = '#fff'; octx.textAlign = 'center'; octx.textBaseline = 'middle';
        const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), rg = document.createRange();
        for (let t; (t = tw.nextNode()); ) for (let k = 0; k < t.length; k++) {
          rg.setStart(t, k); rg.setEnd(t, k + 1); const b = rg.getBoundingClientRect(), ch = t.data[k];
          if (b.width && ch.trim()) octx.fillText(up ? ch.toUpperCase() : ch, b.left - o.left + b.width / 2, b.top - o.top + b.height / 2);
        }
        octx.setTransform(1, 0, 0, 1, 0, 0);
      };
      text(document.querySelector('.name'));
      octx.drawImage(src, 0, 0, gw, gh);
      text(document.querySelector('.role'));
      return { data: octx.getImageData(0, 0, gw, gh).data, gw, gh };
    };
    const build = (g0) => {
      step = gstep;
      let g = sampleGrid(g0.data, g0.gw, g0.gh, 30, Infinity), gr = g0;
      if (g.xs.length > cap) { step = gstep * Math.sqrt(g.xs.length / cap); gr = grab(step); g = sampleGrid(gr.data, gr.gw, gr.gh, 30, cap); }
      n = g.xs.length;
      const f = () => new Float32Array(n);
      s = { x: f(), y: f(), vx: f(), vy: f(), hx: f(), hy: f(), row: new Uint8Array(n), wh: new Uint8Array(n), cx: new Uint16Array(n), cy: new Uint16Array(n) };
      letter = new Uint8Array(n);
      const cols = Math.ceil(W / step) + 2; rainRows = Math.ceil(H / step) + 1;
      spd = new Float32Array(cols); ph = new Float32Array(cols);
      for (let c = 0; c < cols; c++) { spd[c] = 9 + ((c * 37) % 13); ph[c] = (((c * 7919) % 1000) / 1000) * (rainRows + TRAIL); } // cells per second, start offset
      cv.width = mask.width = Math.round(W * dpr); cv.height = mask.height = Math.round(H * dpr);
      const m = mask.getContext('2d'); m.fillStyle = '#07070a';
      for (let i = 0; i < n; i++) {
        s.hx[i] = s.x[i] = (g.xs[i] + 0.5) * step; s.hy[i] = s.y[i] = (g.ys[i] + 0.5) * step;
        s.row[i] = g.lv[i]; s.cx[i] = g.xs[i]; s.cy[i] = g.ys[i]; letter[i] = (i * 7919) % LETTERS.length; s.wh[i] = Math.random() < 0.2 ? 1 : 0;
        m.fillRect(Math.floor((g.xs[i] * step) * dpr), Math.floor((g.ys[i] * step) * dpr), Math.ceil(step * dpr), Math.ceil(step * dpr));
      }
      buildAtlas(); draw(performance.now()); wake();
    };
    // every 200ms: while #c is changing show it live; once it holds still, rebuild the particles from it
    const check = () => {
      if (root.classList.contains('glassing')) { root.classList.remove('particles'); return; }
      const r = src.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(devicePixelRatio || 1, 2);
      if (!W || !H) return;
      const g = grab(gstep); let sum = 0;
      for (let i = 0; i < g.data.length; i++) sum += g.data[i];
      const changed = sum !== prevSum; prevSum = sum;
      if (changed) { root.classList.remove('particles'); return; }
      if (sum !== builtSum) { build(g); builtSum = sum; }
      root.classList.add('particles'); wake(); // restart the rain if glassing had paused it
    };
    const go = () => { if (!tick) tick = setInterval(check, 200); };
    const stop = () => { clearInterval(tick); tick = 0; };
    const resize = () => { builtSum = -2; check(); };
    const move = (e) => {
      if (!s) return;
      const r = cv.getBoundingClientRect();
      ptr = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
      if (ptr) wake();
    };
    const vio = new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis) { go(); wake(); } else stop(); });
    vio.observe(stage);

    addEventListener('resize', resize); addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(raf); stop(); vio.disconnect(); io.disconnect();
      removeEventListener('resize', resize); removeEventListener('pointermove', move);
      root.classList.remove('particles'); cv.remove();
    };
  }, [ok, on]);

  if (!ok) return null;
  return <button type="button" className={`hp-toggle${away ? ' hide' : ''}`} aria-pressed={on} onClick={() => { if (!on) { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } setOn((v) => !v); }}>Letter particles</button>;
}

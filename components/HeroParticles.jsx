'use client';
import { useEffect, useState } from 'react';
import site from '../content/site.json';
import { sampleGrid, buildHash, pushFrom, springStep } from '../lib/letter-particles.js';
import '../app/particles.css';

const COLORS = ['#d6d7dc', '#ffc21a'], ALPHAS = [0.3, 0.5, 0.75, 1], MQ = '(hover: hover) and (pointer: fine) and (min-width: 600px) and (orientation: landscape) and (prefers-reduced-motion: no-preference)';
const LETTERS = [...new Set((site.name + site.role).toUpperCase().replace(/[^A-Z]/g, ''))].join('');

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
    const cap = lite ? 4500 : 9000, base = lite ? 8 : 6;
    const cv = document.createElement('canvas'); cv.className = 'hp-canvas'; cv.setAttribute('aria-hidden', 'true');
    src.after(cv);
    const ctx = cv.getContext('2d'), off = document.createElement('canvas'), octx = off.getContext('2d', { willReadFrequently: true });
    const mask = document.createElement('canvas');
    let step = base, s = null, n = 0, atlas = null, cell = 0, dpr = 1, W = 0, H = 0, raf = 0, ptr = null, tick = 0, vis = true, letter = null, prevSum = -1, builtSum = -2;

    const buildAtlas = () => {
      cell = Math.ceil(step * 1.7 * dpr);
      atlas = document.createElement('canvas'); atlas.width = cell * LETTERS.length; atlas.height = cell * 8;
      const a = atlas.getContext('2d'); a.font = `700 ${Math.round(step * 1.3 * dpr)}px sans-serif`; a.textAlign = 'center'; a.textBaseline = 'middle';
      for (let c = 0; c < 2; c++) for (let l = 0; l < 4; l++) for (let i = 0; i < LETTERS.length; i++) {
        a.globalAlpha = ALPHAS[l]; a.fillStyle = COLORS[c]; a.fillText(LETTERS[i], i * cell + cell / 2, (c * 4 + l) * cell + cell / 2);
      }
    };
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(mask, 0, 0); // opaque cells hide the name between letters
      for (let i = 0; i < n; i++) {
        const row = s.row[i] * cell, col = letter[i] * cell, x = Math.round((s.x[i] - cell / 2 / dpr) * dpr), y = Math.round((s.y[i] - cell / 2 / dpr) * dpr);
        ctx.drawImage(atlas, col, row, cell, cell, x, y, cell, cell);
      }
    };
    const frame = () => {
      raf = 0;
      if (!vis || root.classList.contains('glassing')) return; // resumes via wake()
      if (ptr) { pushFrom(s, buildHash(s.x, s.y, n, 40, W, H), ptr.x, ptr.y, 60, 2.2); ptr = null; } // push only on pointer movement, so it can settle
      const moving = springStep(s, n);
      draw();
      if (moving) raf = requestAnimationFrame(frame);
    };
    const wake = () => { if (!raf && s) raf = requestAnimationFrame(frame); };

    const grab = (st) => {
      const gw = Math.max(1, Math.round(W / st)), gh = Math.max(1, Math.round(H / st));
      off.width = gw; off.height = gh; octx.drawImage(src, 0, 0, gw, gh);
      return { data: octx.getImageData(0, 0, gw, gh).data, gw, gh };
    };
    const build = (g0) => {
      step = base;
      let g = sampleGrid(g0.data, g0.gw, g0.gh, 30, Infinity), gr = g0;
      if (g.xs.length > cap) { step = Math.ceil(base * Math.sqrt(g.xs.length / cap)); gr = grab(step); g = sampleGrid(gr.data, gr.gw, gr.gh, 30, cap); }
      n = g.xs.length;
      const f = () => new Float32Array(n);
      s = { x: f(), y: f(), vx: f(), vy: f(), hx: f(), hy: f(), row: new Uint8Array(n) };
      letter = new Uint8Array(n);
      cv.width = mask.width = Math.round(W * dpr); cv.height = mask.height = Math.round(H * dpr);
      const m = mask.getContext('2d'); m.fillStyle = '#07070a';
      for (let i = 0; i < n; i++) {
        s.hx[i] = s.x[i] = (g.xs[i] + 0.5) * step; s.hy[i] = s.y[i] = (g.ys[i] + 0.5) * step;
        s.row[i] = g.gold[i] * 4 + g.lv[i]; letter[i] = (i * 7919) % LETTERS.length;
        m.fillRect(Math.floor((g.xs[i] * step) * dpr), Math.floor((g.ys[i] * step) * dpr), Math.ceil(step * dpr), Math.ceil(step * dpr));
      }
      buildAtlas(); draw();
    };
    // every 200ms: while #c is changing show it live; once it holds still, rebuild the particles from it
    const check = () => {
      if (root.classList.contains('glassing')) { root.classList.remove('particles'); return; }
      const r = src.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(devicePixelRatio || 1, 2);
      if (!W || !H) return;
      const g = grab(base); let sum = 0;
      for (let i = 0; i < g.data.length; i++) sum += g.data[i];
      const changed = sum !== prevSum; prevSum = sum;
      if (changed) { root.classList.remove('particles'); return; }
      if (sum !== builtSum) { build(g); builtSum = sum; }
      root.classList.add('particles');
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
  return <button type="button" className={`hp-toggle${away ? ' hide' : ''}`} aria-pressed={on} onClick={() => setOn((v) => !v)}>Letter particles</button>;
}

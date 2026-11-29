'use client';
import { useEffect, useRef } from 'react';
import { BLOB, canWrap, share, spring, squish, wrapShape } from '@/lib/cursor-math';

const WRAP = 'a, button, [role="switch"], [data-cursor="wrap"]';
const FIELD = 'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"])';

// An elastic ring that inverts what is under it, plus a small inverted dot on the real hotspot.
export default function Cursor() {
  const blobRef = useRef(null);
  const dotRef = useRef(null);

  useEffect(() => {
    const blob = blobRef.current;
    const dot = dotRef.current;
    const root = document.documentElement;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listeners = new AbortController();
    const on = (target, type, fn) => target.addEventListener(type, fn, { capture: true, passive: true, signal: listeners.signal });
    const pointer = { x: 0, y: 0 };
    const sx = { p: 0, v: 0 };
    const sy = { p: 0, v: 0 };
    const size = { w: BLOB, h: BLOB, r: BLOB / 2 };
    let over = null; // the control being wrapped
    let shown = false;
    let raf = 0;
    let last = 0;

    const near = (a, b) => Math.abs(a - b) < .2;

    function frame(now) {
      raf = 0;
      const seconds = last ? Math.min(.064, (now - last) / 1000) : 1 / 60;
      last = now;
      const calm = still.matches;
      if (over && !over.isConnected) over = null;
      const rect = over?.getBoundingClientRect();
      const wrap = rect && canWrap(rect) ? wrapShape(rect, pointer.x, pointer.y) : null;
      const sizeShare = calm ? 1 : share(.2, seconds);
      const to = wrap ?? { w: BLOB, h: BLOB, r: BLOB / 2 };
      for (const k of ['w', 'h', 'r']) size[k] += (to[k] - size[k]) * sizeShare;

      let stretch = null;
      if (wrap) {
        for (const [axis, k] of [[sx, 'x'], [sy, 'y']]) {
          axis.p += (wrap[k] - axis.p) * sizeShare;
          axis.v = 0;
        }
      } else if (calm) {
        Object.assign(sx, { p: pointer.x, v: 0 });
        Object.assign(sy, { p: pointer.y, v: 0 });
      } else {
        Object.assign(sx, spring(sx, pointer.x, seconds));
        Object.assign(sy, spring(sy, pointer.y, seconds));
        stretch = squish(pointer.x - sx.p, pointer.y - sy.p);
      }

      blob.style.width = `${size.w + (stretch?.grow ?? 0)}px`;
      blob.style.height = `${size.h}px`;
      blob.style.borderRadius = `${size.r + (stretch ? stretch.grow / 2 : 0)}px`;
      blob.style.transform = `translate3d(${sx.p}px, ${sy.p}px, 0) translate(-50%, -50%)${
        stretch ? ` rotate(${stretch.angle}rad) scale(${stretch.scaleX}, ${stretch.scaleY})` : ''}`;
      dot.style.opacity = wrap ? '0' : '1';

      const goal = wrap ?? { x: pointer.x, y: pointer.y };
      const settled = near(sx.p, goal.x) && near(sy.p, goal.y) && Math.abs(sx.v) + Math.abs(sy.v) < 4
        && near(size.w, to.w) && near(size.h, to.h) && near(size.r, to.r);
      if (settled) last = 0;
      else wake();
    }
    function wake() {
      if (shown && !raf) raf = requestAnimationFrame(frame);
    }

    const hide = () => {
      shown = false;
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      blob.style.visibility = dot.style.visibility = 'hidden';
      root.classList.remove('has-cursor');
    };
    // returns false in a form field, where the system cursor is the better one
    const aim = (target) => {
      if (target.closest?.(FIELD)) { hide(); return false; }
      over = target.closest?.(WRAP) ?? null;
      return true;
    };
    const press = (event) => {
      if (event.pointerType === 'mouse') blob.toggleAttribute('data-down', (event.buttons & 1) === 1);
    };

    on(window, 'pointermove', (event) => {
      if (event.pointerType !== 'mouse' || !fine.matches) return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (!aim(event.target)) return;
      // the dot is moved on the event itself, so it never trails the real hotspot
      dot.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0) translate(-50%, -50%)`;
      if (!shown) {
        Object.assign(sx, { p: pointer.x, v: 0 });
        Object.assign(sy, { p: pointer.y, v: 0 });
        shown = true;
        blob.style.visibility = dot.style.visibility = 'visible';
        root.classList.add('has-cursor');
      }
      press(event);
      wake();
    });
    // also fires when the page scrolls under a still mouse
    on(window, 'pointerover', (event) => { if (event.pointerType === 'mouse' && shown && aim(event.target)) wake(); });
    on(window, 'scroll', () => { if (over) wake(); });
    on(window, 'pointerdown', press);
    on(window, 'pointerup', press);
    on(window, 'pointercancel', (event) => { if (event.pointerType === 'mouse') hide(); }); // native drag
    on(window, 'pointerout', (event) => { if (event.pointerType === 'mouse' && !event.relatedTarget) hide(); });
    on(window, 'blur', hide);
    on(fine, 'change', () => { if (!fine.matches) hide(); });

    return () => {
      listeners.abort();
      hide();
      blob.removeAttribute('data-down');
    };
  }, []);

  return (
    <>
      <div ref={blobRef} className="cursor" aria-hidden="true" />
      <div ref={dotRef} className="cursor-dot" aria-hidden="true" />
    </>
  );
}

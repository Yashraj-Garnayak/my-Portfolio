'use client';
import { useEffect, useRef } from 'react';

export default function Scene3D() {
  const host = useRef(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
    let stop;
    let gone = false;
    let started = false;
    let idle;
    const events = new AbortController();
    const start = () => {
      if (started) return;
      started = true;
      events.abort();
      window.cancelIdleCallback ? cancelIdleCallback(idle) : clearTimeout(idle);
      // three.js is loaded after the page, so it does not delay the hero
      Promise.all([import('three'), import('@/lib/scene')]).then(([THREE, { startScene }]) => {
        if (!gone) stop = startScene(THREE, host.current);
      }).catch((error) => console.warn('3D background not loaded', error));
    };
    // After the first paint and an idle moment (1.5 s at most), or sooner at the first scroll/key/touch.
    // shortcut: the rack/ring section is far below the hero, so "first scroll" covers "section nears".
    idle = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 1200);
    for (const type of ['scroll', 'wheel', 'touchstart', 'keydown']) addEventListener(type, start, { passive: true, signal: events.signal });
    return () => {
      gone = true;
      events.abort();
      window.cancelIdleCallback ? cancelIdleCallback(idle) : clearTimeout(idle);
      stop?.();
    };
  }, []);
  return <div ref={host} className="scene3d" aria-hidden="true" />;
}

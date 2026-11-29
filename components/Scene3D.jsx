'use client';
import { useEffect, useRef } from 'react';

export default function Scene3D() {
  const host = useRef(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
    let stop;
    let gone = false;
    // three.js is loaded after the page, so it does not delay the hero
    Promise.all([import('three'), import('@/lib/scene')]).then(([THREE, { startScene }]) => {
      if (!gone) stop = startScene(THREE, host.current);
    }).catch((error) => console.warn('3D background not loaded', error));
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  return <div ref={host} className="scene3d" aria-hidden="true" />;
}

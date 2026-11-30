'use client';
// The skill keys lean toward the pointer. Children are the server-rendered <li>s.
import { leanAngles } from '@/lib/badge-lean';

function lean(event) {
  if (event.pointerType === 'touch' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const key of event.currentTarget.querySelectorAll('.key')) {
    const { rx, ry } = leanAngles(key.getBoundingClientRect(), event.clientX, event.clientY);
    key.style.setProperty('--rx', `${rx}deg`);
    key.style.setProperty('--ry', `${ry}deg`);
  }
}

function rest(event) {
  for (const key of event.currentTarget.querySelectorAll('.key')) {
    key.style.removeProperty('--rx');
    key.style.removeProperty('--ry');
  }
}

export default function BadgeLean({ children }) {
  return <ul className="badges" onPointerMove={lean} onPointerLeave={rest}>{children}</ul>;
}

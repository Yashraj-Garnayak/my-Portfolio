'use client';
// The skill badges lean toward the pointer.

const clamp = (v) => Math.max(-28, Math.min(28, v));

function lean(event) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const medal of event.currentTarget.querySelectorAll('.medal')) {
    const box = medal.getBoundingClientRect();
    medal.style.setProperty('--ry', `${clamp((event.clientX - box.left - box.width / 2) / 9)}deg`);
    medal.style.setProperty('--rx', `${clamp((box.top + box.height / 2 - event.clientY) / 9)}deg`);
  }
}

function rest(event) {
  for (const medal of event.currentTarget.querySelectorAll('.medal')) medal.removeAttribute('style');
}

export default function Badges({ badges }) {
  return (
    <ul className="badges" onPointerMove={lean} onPointerLeave={rest}>
      {badges.map((b) => <li key={b.name}><span className="medal" aria-hidden="true"><b>{b.mark}</b></span><span>{b.name}</span></li>)}
    </ul>
  );
}

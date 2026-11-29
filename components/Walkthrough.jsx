'use client';
// The video-style walkthrough player (was legacy-static/projects/project.js).
// It has no state, so React never re-renders it and the effect may drive the DOM directly.
import { useEffect, useRef } from 'react';

const SECONDS = 4;

// How far through the walkthrough: which step, and how much of it has played (0 to 1).
function stepAt(ms, count, stepMs) {
  const at = Math.min(Math.max(ms, 0), count * stepMs);
  const step = Math.min(count - 1, Math.floor(at / stepMs));
  return { step, part: Math.min(1, at / stepMs - step), over: at >= count * stepMs };
}

export default function Walkthrough({ steps }) {
  const ref = useRef(null);

  useEffect(() => {
    const player = ref.current;
    const nodes = [...player.querySelectorAll('.flow li')];
    const segments = [...player.querySelectorAll('.seg')];
    const caption = player.querySelector('.caption');
    const play = player.querySelector('.play');
    const count = player.querySelector('.count');
    const stepMs = SECONDS * 1000;
    let time = 0;
    let last = null; // set while playing
    let frame = 0;
    let wanted = !matchMedia('(prefers-reduced-motion: reduce)').matches; // false once the visitor pauses
    let shownStep = -1;

    const draw = () => {
      const { step, part } = stepAt(time, nodes.length, stepMs);
      segments.forEach((s, i) => s.style.setProperty('--fill', i < step ? 1 : i === step ? (last === null && part === 0 ? 1 : part) : 0));
      if (step === shownStep) return;
      shownStep = step;
      nodes.forEach((node, i) => {
        node.classList.toggle('done', i < step);
        node.classList.toggle('now', i === step);
      });
      segments.forEach((s, i) => s.setAttribute('aria-current', i === step ? 'step' : 'false'));
      caption.textContent = nodes[step].querySelector('.say').textContent;
      count.textContent = `${step + 1} / ${nodes.length}`;
    };
    const label = () => {
      play.textContent = last === null ? '▶' : '❚❚';
      play.setAttribute('aria-label', last === null ? 'Play' : 'Pause');
      // screen readers hear captions only when the visitor steps through by hand
      caption.setAttribute('aria-live', last === null ? 'polite' : 'off');
    };
    const tick = (now) => {
      if (last === null) return;
      time += now - last.at;
      last.at = now;
      if (stepAt(time, nodes.length, stepMs).over) time = 0; // loops like a short video
      draw();
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (last !== null) return;
      last = { at: performance.now() };
      label();
      frame = requestAnimationFrame(tick);
    };
    const pause = () => {
      last = null;
      cancelAnimationFrame(frame);
      label();
    };
    const jump = (step) => {
      wanted = false;
      pause();
      time = ((step + nodes.length) % nodes.length) * stepMs;
      draw();
    };

    const events = new AbortController();
    const onClick = (el, handler) => el.addEventListener('click', handler, { signal: events.signal });
    onClick(play, () => {
      wanted = last === null;
      if (wanted) start();
      else pause();
    });
    onClick(player.querySelector('.prev'), () => jump(shownStep - 1));
    onClick(player.querySelector('.next'), () => jump(shownStep + 1));
    segments.forEach((segment, i) => onClick(segment, () => jump(i)));
    // plays only while it is on screen
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) pause();
      else if (wanted) start();
    }, { threshold: .35 });
    watch.observe(player);
    draw();
    label();

    return () => {
      events.abort();
      watch.disconnect();
      pause();
    };
  }, [steps]);

  return (
    <div className="player glass" ref={ref}>
      <div className="screen">
        <ol className="flow">
          {steps.map((s, i) => (
            <li key={i}><span className="orb" aria-hidden="true">{i + 1}</span><b>{s.label}</b><span className="say">{s.caption}</span></li>
          ))}
        </ol>
        <p className="caption" aria-live="polite" />
      </div>
      <div className="controls">
        <button type="button" className="prev" aria-label="Previous step">‹</button>
        <button type="button" className="play" aria-label="Play">▶</button>
        <button type="button" className="next" aria-label="Next step">›</button>
        <div className="segments">
          {steps.map((s, i) => <button key={i} type="button" className="seg" aria-label={`Step ${i + 1}: ${s.label}`}><i /></button>)}
        </div>
        <span className="count" aria-hidden="true" />
      </div>
    </div>
  );
}

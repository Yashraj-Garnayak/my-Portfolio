'use client';
// The globe behind the About text, and the way the About panel rises over the Journey section (app/about.css).
import { useEffect, useRef } from 'react';
import { RADIUS, createGlobe } from '@/lib/globe';

export default function AboutScene({ labels }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const hold = canvas.parentElement;
    const copy = hold.querySelector('.about-copy');
    const about = document.getElementById('about');
    const journey = document.getElementById('journey');
    const pair = about.parentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const events = new AbortController();
    const options = { signal: events.signal };
    let globe = null;
    let raf = 0;
    let queued = 0;
    let last = null;
    let seconds = 0;
    let rise = 0;
    let near = false;
    let written = ''; // the last --rise, so an unchanged value is not written again

    const spinning = () => globe && near && rise > .3 && !reduced.matches;
    function frame(now) {
      raf = 0;
      if (!spinning()) return;
      if (last !== null) seconds += Math.min(100, now - last) / 1000;
      last = now;
      globe.draw(seconds);
      raf = requestAnimationFrame(frame);
    }
    function wake() {
      if (!raf && spinning()) {
        last = null;
        raf = requestAnimationFrame(frame);
      }
    }
    function update() {
      queued = 0;
      rise = Math.min(1, Math.max(0, 1 - about.getBoundingClientRect().top / innerHeight));
      const text = rise.toFixed(3);
      if (text !== written) about.style.setProperty('--rise', written = text);
      wake();
    }
    const schedule = () => { queued ||= requestAnimationFrame(update); };

    function resize() {
      // the sphere is 1.25 times the text's height; the canvas has room around it for the glow and the label
      const size = Math.round((copy.offsetHeight * 1.25) / (2 * RADIUS));
      hold.style.setProperty('--globe-size', `${size}px`);
      hold.style.setProperty('--globe-cy', `${copy.offsetTop + copy.offsetHeight / 2}px`);
      pair.style.setProperty('--journey-h', `${journey.offsetHeight}px`);
      globe?.resize(size);
      globe?.draw(reduced.matches ? 0 : seconds);
      schedule();
    }
    const sizes = new ResizeObserver(resize);
    for (const el of [journey, copy, hold]) sizes.observe(el);
    const seen = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      schedule();
    });
    seen.observe(about);

    // A stuck Journey section reports where it is stuck, not where it belongs, so jumps are aimed by hand.
    const covering = () => document.documentElement.classList.contains('scrub');
    const scrollInto = (offset) => scrollTo({ top: pair.getBoundingClientRect().top + scrollY + offset, behavior: 'instant' });
    document.addEventListener('click', (event) => {
      if (!covering() || event.button || event.metaKey || event.ctrlKey || event.shiftKey || !event.target.closest('a[href="#journey"]')) return;
      event.preventDefault();
      history.pushState(null, '', '#journey');
      scrollInto(0);
    }, options);
    // and a card reached with the keyboard from below must not stay hidden under the About panel
    journey.addEventListener('focusin', (event) => {
      if (!covering() || !event.target.matches(':focus-visible')) return;
      const box = event.target.getBoundingClientRect();
      if (box.bottom > about.getBoundingClientRect().top) scrollInto(box.top - journey.getBoundingClientRect().top - innerHeight * .3);
    }, options);

    // off screen, --rise is 0 (below) or 1 (above) and the observer above schedules the update that sets it
    addEventListener('scroll', () => { if (near) schedule(); }, { ...options, passive: true });
    addEventListener('resize', resize, options);
    reduced.addEventListener('change', resize, options);

    fetch('/globe-dots.json', options)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(response.statusText))))
      .then(({ dots }) => {
        if (events.signal.aborted) return;
        globe = createGlobe(canvas, dots, labels, getComputedStyle(canvas).fontFamily);
        resize();
      })
      .catch((error) => { if (!events.signal.aborted) console.warn('Globe not loaded', error); });

    return () => {
      events.abort();
      sizes.disconnect();
      seen.disconnect();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(queued);
      about.style.removeProperty('--rise');
      hold.style.removeProperty('--globe-size');
      hold.style.removeProperty('--globe-cy');
      pair.style.removeProperty('--journey-h');
    };
  }, [labels]);
  return <canvas ref={ref} className="globe" aria-hidden="true" />;
}

'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import table from '@/lib/skill-icons.json';
import {
  NARROW_COLUMNS, REPEAT_MS, SHORTCUTS, WIDE_COLUMNS,
  capColours, moveFocus, shortcutIndex, skillInfo, throttle,
} from '@/lib/keyboard-layout';

const STORE = 'skill-colours-v2';
const HINT = 'Press a skill';

export default function SkillKeyboard({ skills }) {
  const keys = useMemo(() => skills.map((skill) => ({ skill, ...skillInfo(skill, table.skills) })), [skills]);
  const [mounted, setMounted] = useState(false);
  const [columns, setColumns] = useState(WIDE_COLUMNS);
  const [mode, setMode] = useState('brand');
  const [active, setActive] = useState(0);
  const [is3d, setIs3d] = useState(false);
  const [hovered, setHovered] = useState(null);
  const [status, setStatus] = useState(HINT);
  const [spot, setSpot] = useState(null);
  const root = useRef(null);
  const host = useRef(null);
  const grid = useRef(null);
  const board = useRef(null); // the 3D keyboard, when there is one
  const modeRef = useRef(mode);
  const timers = useRef(new Map());
  const allow = useRef(null);
  allow.current ??= throttle(REPEAT_MS);

  // the same press shown on the flat key and on the 3D one
  const show = (index, kind, ms) => {
    const button = grid.current?.children[index];
    if (!button) return;
    clearTimeout(timers.current.get(index));
    button.dataset.lit = kind;
    if (ms) timers.current.set(index, setTimeout(() => delete button.dataset.lit, ms));
  };
  const send = (index, source) => {
    const { skill, group } = keys[index];
    if (!allow.current(index, performance.now())) return;
    setStatus(`${skill} · VPC ${group.toUpperCase()}`);
    document.dispatchEvent(new CustomEvent('skill:send', { detail: { skill, group, source } }));
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    setMounted(true);
    try {
      if (localStorage.getItem(STORE) === 'themed') setMode('themed');
    } catch { /* storage blocked: the switch still works for this visit */ }
    const narrow = matchMedia('(max-width: 759px)');
    const apply = () => setColumns(narrow.matches ? NARROW_COLUMNS : WIDE_COLUMNS);
    apply();
    narrow.addEventListener('change', apply);
    const pending = timers.current;
    return () => {
      narrow.removeEventListener('change', apply);
      pending.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    modeRef.current = mode;
    board.current?.setMode(mode);
  }, [mode]);

  // the 3D keyboard is built when it first comes near the screen, and sleeps when it leaves
  useEffect(() => {
    if (!mounted) return undefined;
    let gone = false;
    let loading = false;
    let visible = false;
    let canvas = null;
    let sizes = null;
    const listeners = new AbortController();
    const flat = () => {
      listeners.abort(); // first, so that our own dispose is not taken for a lost context
      sizes?.disconnect();
      board.current?.dispose();
      board.current = null;
      canvas?.remove();
      canvas = null;
      setIs3d(false);
    };
    async function build() {
      loading = true;
      try {
        const { createKeyboard } = await import('@/lib/keyboard3d');
        if (gone) return;
        canvas = document.createElement('canvas'); // a fresh one each time: dispose() gives up its context
        host.current.append(canvas);
        canvas.addEventListener('webglcontextlost', flat, { signal: listeners.signal });
        board.current = createKeyboard(canvas, {
          skills: keys,
          columns,
          mode: modeRef.current,
          onHover: setHovered,
          onPress: (index) => { setActive(index); sendRef.current(index, 'pointer'); },
          onSwitchMove: (x, y) => setSpot({ left: x, top: y }),
        });
        board.current.setActive(visible);
        sizes = new ResizeObserver(() => board.current?.resize());
        sizes.observe(host.current);
        setIs3d(true);
      } catch (error) {
        console.warn('3D keyboard not available, showing the flat one', error);
        flat();
      }
    }
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      board.current?.setActive(visible);
      if (visible && !loading) build();
    }, { rootMargin: '100px' });
    watch.observe(root.current);
    return () => {
      gone = true;
      watch.disconnect();
      flat();
    };
  }, [mounted, columns, keys]);

  useEffect(() => {
    const reply = ({ detail }) => {
      const index = skills.indexOf(detail?.skill);
      if (index < 0) return;
      setStatus(`${detail.skill} · VPC ${String(detail.group).toUpperCase()} · cache ${detail.cache} · ${(detail.ms / 1000).toFixed(1)} s`);
      board.current?.pulse(index);
      show(index, 'reply', 600);
    };
    document.addEventListener('skill:reply', reply);
    return () => document.removeEventListener('skill:reply', reply);
  }, [skills]);

  // the visitor's own keyboard, on wide screens and only while the keys are on screen
  useEffect(() => {
    if (columns !== WIDE_COLUMNS) return undefined;
    const held = new Map();
    let inView = false;
    const watch = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: .4 });
    watch.observe(root.current);
    const release = (code) => {
      const index = held.get(code);
      if (index === undefined) return;
      held.delete(code);
      board.current?.press(index, false);
      show(index, 'press', 120);
    };
    const releaseAll = () => [...held.keys()].forEach(release);
    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener('keydown', (event) => {
      const index = inView ? shortcutIndex(event, keys.length) : -1;
      if (index < 0 || event.defaultPrevented) return;
      event.preventDefault();
      held.set(event.code, index);
      board.current?.press(index, true);
      show(index, 'press');
      sendRef.current(index, 'key');
    }, { signal });
    addEventListener('keyup', (event) => release(event.code), { signal });
    addEventListener('blur', releaseAll, { signal });
    document.addEventListener('visibilitychange', releaseAll, { signal });
    return () => {
      releaseAll();
      listeners.abort();
      watch.disconnect();
    };
  }, [columns, keys]);

  const toggle = () => {
    const next = mode === 'brand' ? 'themed' : 'brand';
    setMode(next);
    try {
      localStorage.setItem(STORE, next);
    } catch { /* storage blocked */ }
  };

  const onKeyDown = (event) => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
    if (!/^(Arrow|Home$|End$)/.test(event.key)) return;
    event.preventDefault();
    grid.current.children[moveFocus(active, event.key, columns, keys.length)].focus();
  };

  return (
    <div ref={root} className={`skill-keyboard${is3d ? ' is-3d' : ''}`}>
      <p className="kb-readout" aria-live="polite">{hovered === null ? status : `${keys[hovered].skill} · VPC ${keys[hovered].group.toUpperCase()}`}</p>
      <div className="kb-stage">
        <div ref={grid} className="kb-grid" role="group" aria-label="Skills keyboard. Arrow keys move, Enter sends a request." onKeyDown={onKeyDown}>
          {keys.map(({ skill, icon, text, hex }, i) => {
            const colours = capColours(hex, mode);
            return (
              <button
                key={skill}
                type="button"
                aria-label={skill}
                title={skill}
                aria-keyshortcuts={columns === WIDE_COLUMNS ? SHORTCUTS[i]?.label : undefined}
                tabIndex={!mounted || i === active ? 0 : -1}
                style={{ '--cap': colours.cap, '--ink': colours.ink }}
                onClick={(event) => {
                  show(i, 'press', 180);
                  board.current?.press(i);
                  send(i, event.detail === 0 ? 'focus' : 'pointer');
                }}
                onFocus={(event) => {
                  setActive(i);
                  if (!event.target.matches(':focus-visible')) return;
                  setHovered(i);
                  board.current?.setFocus(i);
                }}
                onBlur={() => { setHovered(null); board.current?.setFocus(null); }}
                onPointerEnter={() => setHovered(i)}
                onPointerLeave={() => setHovered(null)}
              >
                {icon && <svg viewBox={`0 0 ${icon.vb} ${icon.vb}`} aria-hidden="true"><path d={icon.d} /></svg>}
                {text && <span aria-hidden="true">{text}</span>}
              </button>
            );
          })}
        </div>
        <div ref={host} className="kb-canvas" aria-hidden="true" />
        {mounted && (
          <button type="button" role="switch" aria-checked={mode === 'brand'} aria-label="Brand colours" title="Brand colours" className="kb-switch" style={is3d && spot ? spot : undefined} onClick={toggle}>
            <span aria-hidden="true">Brand colours</span>
          </button>
        )}
      </div>
      <noscript><p className="kb-names">{skills.join(' · ')}</p></noscript>
    </div>
  );
}

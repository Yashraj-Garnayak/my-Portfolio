// DOM runtime of the request-flow diagram: measures the wires, moves the packets, talks to the skill keyboard.
import {
  AMBIENT_USERS, SCALE_ABOVE, SCALE_HOLD, WIRES, ambientDelay, createCache, createRoundRobin,
  duration, makeRoom, route, stepAt, timeline,
} from './arch-flow.js';

const NS = 'http://www.w3.org/2000/svg';
const TRAIL = 3;
const TRAIL_GAP = 28; // ms

export function createArchDiagram(stage) {
  const svg = stage.querySelector('.arch-wires');
  const log = stage.querySelector('.arch-log');
  const nodes = new Map([...stage.querySelectorAll('[data-node]')].map((el) => [el.dataset.node, el]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const make = (tag, parent, className) => {
    const el = document.createElementNS(NS, tag);
    el.setAttribute('class', className);
    parent.appendChild(el);
    return el;
  };
  const wireLayer = make('g', svg, 'arch-paths');
  const packetLayer = make('g', svg, 'arch-packets');
  const wires = new Map(WIRES.map(([from, to]) => {
    const el = make('path', wireLayer, 'arch-wire');
    if (to.endsWith('3') || from.endsWith('3')) el.dataset.spare = to.includes('-a') ? 'a' : 'b';
    return [`${from}>${to}`, { el, length: 0, lit: 0 }];
  }));

  const cacheFor = createCache();
  const nextInstance = createRoundRobin();
  let packets = [];
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let lastLog = -Infinity;
  const timers = new Set();
  const ambient = new Map();
  const scaled = { a: 0, b: 0 }; // pending hide timer of the third instance, 0 while it is hidden
  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id) => { clearTimeout(id); timers.delete(id); };
  const running = () => onScreen && !document.hidden;

  // offsets ignore transforms, so a section that is still swinging into place measures the same
  function box(name) {
    let el = nodes.get(name);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let x = 0;
    let y = 0;
    for (; el && el !== stage; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h };
  }

  function shape(from, to, width) {
    const a = box(from);
    const b = box(to);
    const down = () => {
      const k = (b.y - a.b) * .75;
      return `M${a.cx} ${a.b}C${a.cx} ${a.b + k} ${b.cx} ${b.y - k} ${b.cx} ${b.y}`;
    };
    // round the outside of the stage, clear of whatever lies in between (narrow layout)
    const gutter = (right) => {
      const edge = right ? width + 14 : -14;
      const x0 = right ? a.r : a.x;
      const x1 = right ? b.r : b.x;
      return `M${x0} ${a.cy}C${edge} ${a.cy} ${edge} ${b.cy} ${x1} ${b.cy}`;
    };
    if (from === 'user-key') return down();
    if (from.startsWith('user-')) {
      const right = a.cx > width / 2;
      if (a.b <= box('user-key').y + 1) return gutter(right);
      const x1 = right ? b.r : b.x;
      return `M${a.cx} ${a.b}C${a.cx} ${b.cy} ${(a.cx + x1) / 2} ${b.cy} ${x1} ${b.cy}`;
    }
    if (from === 'gateway') {
      return to === 'lb-b' && b.y > box('db-a').b ? gutter(false) : down();
    }
    if (from.startsWith('cache')) return down();
    const mid = (a.r + b.x) / 2;
    return `M${a.r} ${a.cy}C${mid} ${a.cy} ${mid} ${b.cy} ${b.x} ${b.cy}`;
  }

  function measure() {
    const width = stage.offsetWidth;
    if (!width) return;
    svg.setAttribute('viewBox', `0 0 ${width} ${stage.offsetHeight}`);
    for (const [from, to] of WIRES) {
      const wire = wires.get(`${from}>${to}`);
      wire.el.setAttribute('d', shape(from, to, width));
      wire.length = wire.el.getTotalLength();
    }
    if (packets.length) draw();
  }

  function flash(el, ms) {
    el.dataset.lit = '';
    cancel(el.litTimer);
    el.litTimer = later(() => delete el.dataset.lit, ms);
  }

  function showSpare(group, on) {
    nodes.get(`inst-${group}3`).toggleAttribute('data-on', on);
    for (const { el } of wires.values()) if (el.dataset.spare === group) el.toggleAttribute('data-on', on);
  }

  function scale(group) {
    if (packets.filter((p) => p.group === group).length <= SCALE_ABOVE) return;
    if (scaled[group]) cancel(scaled[group]);
    else showSpare(group, true);
    const hide = () => {
      // never pull an instance out from under a request that is using it
      if (packets.some((p) => p.instance === 3 && p.group === group)) {
        scaled[group] = later(hide, 1000);
        return;
      }
      scaled[group] = 0;
      showSpare(group, false);
    };
    scaled[group] = later(hide, SCALE_HOLD);
  }

  function arrive({ user, group, skill, cache, ms }) {
    flash(nodes.get(user), 500);
    if (user !== 'user-key') return;
    const now = performance.now();
    if (now - lastLog >= 2000) {
      lastLog = now;
      log.textContent = `${skill} request: VPC ${group.toUpperCase()}, cache ${cache}`;
    }
    document.dispatchEvent(new CustomEvent('skill:reply', { detail: { skill, group, ms, cache } }));
  }

  function send(user, group, skill) {
    const isAmbient = user !== 'user-key';
    const instance = nextInstance(group, scaled[group] ? 3 : 2);
    const cache = isAmbient ? undefined : cacheFor(skill);
    const path = route({ user, group, instance, cache });
    const steps = timeline(path, (id) => wires.get(id).length);
    const request = { user, group, skill, cache, instance, ms: Math.round(duration(steps)) };

    if (reduced.matches) {
      for (let i = 1; i < path.length; i++) flash(wires.get(`${path[i - 1]}>${path[i]}`).el, 1200);
      for (const name of path) flash(nodes.get(name), 1200);
      later(() => arrive(request), 300);
      return;
    }
    const drop = makeRoom(packets, isAmbient);
    if (drop === null) return;
    if (drop >= 0) remove(packets.splice(drop, 1)[0]);
    const g = make('g', packetLayer, isAmbient ? 'arch-packet' : 'arch-packet gold');
    // dots[0] is the 6 px head, then three fading trail dots
    const dots = Array.from({ length: TRAIL + 1 }, (_, i) => {
      const dot = make('circle', g, 'arch-dot');
      dot.setAttribute('r', String(3 - i * .6));
      dot.style.opacity = String(1 - i * .26);
      return dot;
    });
    packets.push({ ...request, ambient: isAmbient, steps, t: 0, g, dots, at: null });
    scale(group);
    wake();
  }

  const remove = (packet) => packet.g.remove();

  /** Positions every packet; returns those whose response has arrived. */
  function draw() {
    const done = [];
    for (const packet of packets) {
      const now = stepAt(packet.steps, packet.t);
      if (!now) { done.push(packet); continue; }
      const { step, p } = now;
      if (step !== packet.at) {
        packet.at = step;
        if (!packet.ambient) {
          if (step.wire) flash(wires.get(step.wire).el, step.ms + 500);
          else flash(nodes.get(step.node), step.ms + 250);
        }
      }
      packet.g.style.display = step.wire ? '' : 'none'; // inside a node while it works
      if (!step.wire) continue;
      const wire = wires.get(step.wire);
      packet.dots.forEach((dot, i) => {
        const q = Math.max(0, p - (i * TRAIL_GAP) / step.ms);
        const point = wire.el.getPointAtLength((step.back ? 1 - q : q) * wire.length);
        dot.setAttribute('cx', point.x.toFixed(1));
        dot.setAttribute('cy', point.y.toFixed(1));
      });
    }
    return done;
  }

  function tick(time) {
    frame = 0;
    // a long gap (busy main thread) slows the packets down instead of teleporting them
    const dt = last ? Math.min(64, time - last) : 16;
    last = time;
    for (const packet of packets) packet.t += dt;
    const done = draw();
    if (done.length) {
      packets = packets.filter((p) => !done.includes(p));
      done.forEach((p) => { remove(p); arrive(p); });
    }
    wake();
  }

  function wake() {
    if (!frame && packets.length && running()) frame = requestAnimationFrame(tick);
    if (!packets.length) last = 0;
  }

  const sendAmbient = (user) => send(user, Math.random() < .5 ? 'a' : 'b');

  function schedule(user, ms) {
    ambient.set(user, later(() => { sendAmbient(user); schedule(user, ambientDelay()); }, ms));
  }

  function sync() {
    ambient.forEach(cancel);
    ambient.clear();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (reduced.matches) {
      packets.forEach(remove);
      const pending = packets;
      packets = [];
      pending.forEach(arrive);
      return;
    }
    if (!running()) return;
    AMBIENT_USERS.forEach((user, i) => schedule(user, 500 + i * 1500));
    wake();
  }

  const onSend = (event) => {
    const { skill, group } = event.detail ?? {};
    if (typeof skill !== 'string' || !skill) return;
    send('user-key', group === 'a' ? 'a' : 'b', skill);
  };
  const onClick = (event) => {
    const user = event.target.closest('button[data-node]')?.dataset.node;
    if (AMBIENT_USERS.includes(user)) sendAmbient(user);
  };

  const sizes = new ResizeObserver(measure);
  sizes.observe(stage);
  sizes.observe(nodes.get('user-key'));
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  seen.observe(stage);
  document.addEventListener('skill:send', onSend);
  document.addEventListener('visibilitychange', sync);
  stage.addEventListener('click', onClick);
  reduced.addEventListener('change', sync);
  measure();

  return () => {
    sizes.disconnect();
    seen.disconnect();
    document.removeEventListener('skill:send', onSend);
    document.removeEventListener('visibilitychange', sync);
    stage.removeEventListener('click', onClick);
    reduced.removeEventListener('change', sync);
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    timers.clear();
    packets = [];
    wireLayer.remove();
    packetLayer.remove();
    for (const el of nodes.values()) delete el.dataset.lit;
    for (const group of ['a', 'b']) nodes.get(`inst-${group}3`).removeAttribute('data-on');
  };
}

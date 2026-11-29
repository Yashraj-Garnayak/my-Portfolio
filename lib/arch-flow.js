// Pure rules of the request-flow illustration: routes, timings, cache, scaling, packet cap.
// Keep this file import-free: tests load it as a data: URL.

export const SPEED = 520; // px per second
export const MIN_WIRE = 180;
// long wires travel faster than SPEED, so a round trip stays between 1.5 and 2.6 s at any width
export const MAX_WIRE = 235;
export const DWELL = { gateway: 90, lb: 60, inst: 160, cache: 40, db: 220, obj: 160 };
export const MAX_PACKETS = 24;
export const SCALE_ABOVE = 3;
export const SCALE_HOLD = 6000;
export const AMBIENT_USERS = ['user-left', 'user-right'];

export const wireMs = (length) => Math.min(MAX_WIRE, Math.max(MIN_WIRE, (length / SPEED) * 1000));
export const ambientDelay = (random = Math.random()) => 2600 + random * 1600;
export const dwellMs = (node) => DWELL[node.split('-')[0].replace(/\d+$/, '')] ?? 0;

/** Every wire as [from, to]. A wire's id is "from>to". */
export const WIRES = [
  ...['user-left', 'user-key', 'user-right'].map((user) => [user, 'gateway']),
  ...['a', 'b'].flatMap((g) => [
    ['gateway', `lb-${g}`],
    ...[1, 2, 3].flatMap((n) => [
      [`lb-${g}`, `inst-${g}${n}`],
      [`inst-${g}${n}`, `cache-${g}`],
      [`inst-${g}${n}`, `obj-${g}`],
    ]),
    [`cache-${g}`, `db-${g}`],
  ]),
];

/** Nodes of the way in. The keyboard asks the cache (then the database); side visitors fetch from object storage. */
export function route({ user, group, instance, cache }) {
  const head = [user, 'gateway', `lb-${group}`, `inst-${group}${instance}`];
  if (user !== 'user-key') return [...head, `obj-${group}`];
  return cache === 'hit' ? [...head, `cache-${group}`] : [...head, `cache-${group}`, `db-${group}`];
}

/** The first request for a skill misses, repeats hit. */
export function createCache() {
  const seen = new Set();
  return (skill) => {
    if (seen.has(skill)) return 'hit';
    seen.add(skill);
    return 'miss';
  };
}

export function createRoundRobin() {
  const turn = { a: 0, b: 0 };
  return (group, slots) => (turn[group]++ % slots) + 1;
}

/** Steps there (with a dwell at each node) and the same wires back. `length(id)` is in px. */
export function timeline(nodes, length) {
  const there = [];
  const back = [];
  for (let i = 1; i < nodes.length; i++) {
    const wire = `${nodes[i - 1]}>${nodes[i]}`;
    const ms = wireMs(length(wire));
    there.push({ wire, ms, back: false }, { node: nodes[i], ms: dwellMs(nodes[i]) });
    back.unshift({ wire, ms, back: true });
  }
  return [...there, ...back];
}

export const duration = (steps) => steps.reduce((sum, step) => sum + step.ms, 0);

/** The step running at time t and how far through it (0..1); null once the response has arrived. */
export function stepAt(steps, t) {
  let start = 0;
  for (const step of steps) {
    if (t < start + step.ms) return { step, p: Math.max(0, (t - start) / step.ms) };
    start += step.ms;
  }
  return null;
}

/**
 * Room for one more packet? `packets` is oldest first, each { ambient }.
 * -1: there is room. null: refuse the new one. Otherwise the index to drop.
 */
export function makeRoom(packets, ambient) {
  if (packets.length < MAX_PACKETS) return -1;
  const oldest = packets.findIndex((packet) => packet.ambient);
  if (oldest >= 0) return oldest;
  return ambient ? null : 0;
}

// Pure maths for the About globe (lib/globe.js). Keep this file import-free: tests load it as a data: URL.
const RAD = Math.PI / 180;
export const TILT = 18;      // degrees north that face the viewer
export const START_LON = 30; // degrees east in the middle at the start
export const SPIN = 6;       // degrees a second

/** The longitude in the middle after t seconds. It falls, so the surface moves east as the Earth does. */
export const centreLon = (t) => START_LON - SPIN * t;

/** A point on the unit sphere, seen from longitude 0: x right, y north, z towards the viewer. */
export function vector(lat, lon) {
  const c = Math.cos(lat * RAD);
  return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)];
}

/** Orthographic projection of such a vector. x right, y down (as on a canvas), z > 0 is the front. */
export function project([x, y, z], lon0, tilt = TILT) {
  const a = lon0 * RAD;
  const b = tilt * RAD;
  const px = x * Math.cos(a) - z * Math.sin(a);
  const pz = x * Math.sin(a) + z * Math.cos(a);
  return [px, pz * Math.sin(b) - y * Math.cos(b), y * Math.sin(b) + pz * Math.cos(b)];
}

/** A great-circle route from a to b (unit vectors, not opposite) in n steps, lifted off the surface in the middle. */
export function arc(a, b, n = 48, lift = .16) {
  const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const s = Math.sin(angle) || 1;
    const u = angle ? Math.sin((1 - t) * angle) / s : 1 - t;
    const v = angle ? Math.sin(t * angle) / s : t;
    const up = 1 + lift * (angle / Math.PI) * 2 * Math.sin(Math.PI * t);
    return a.map((value, k) => (value * u + b[k] * v) * up);
  });
}

/** Is a projected point in view? Lifted points also show where they stick out past the edge. */
export const visible = ([x, y, z]) => z > 0 || x * x + y * y > 1;

// Pure math for the hero letter particles. No imports.

// Brightness 0..3 from luma 0..255.
export const levelOf = (luma) => Math.min(3, Math.floor(luma / 64));

// RGBA grid -> particles (grid units). Lit = luma * alpha above threshold; gold when clearly warm.
// Over the cap, thins evenly by stride (deterministic).
export function sampleGrid(data, gw, gh, threshold = 30, cap = 9000) {
  const xs = [], ys = [], lv = [], gold = [];
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = (y * gw + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) * (data[i + 3] / 255);
    if (luma <= threshold) continue;
    xs.push(x); ys.push(y); lv.push(levelOf(luma)); gold.push(r - b > 40 && g > b ? 1 : 0);
  }
  const n = xs.length, stride = n > cap ? n / cap : 1, out = { xs: [], ys: [], lv: [], gold: [] };
  for (let f = 0; f < n; f += stride) { const i = Math.floor(f); out.xs.push(xs[i]); out.ys.push(ys[i]); out.lv.push(lv[i]); out.gold.push(gold[i]); }
  return out;
}

// Uniform-grid spatial hash as linked lists: head[cell] -> next[i] -> ... (-1 ends).
export function buildHash(x, y, n, cell, w, h) {
  const cols = Math.max(1, Math.ceil(w / cell)), rows = Math.max(1, Math.ceil(h / cell));
  const head = new Int32Array(cols * rows).fill(-1), next = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = Math.min(cols - 1, Math.max(0, Math.floor(x[i] / cell))), r = Math.min(rows - 1, Math.max(0, Math.floor(y[i] / cell)));
    next[i] = head[r * cols + c]; head[r * cols + c] = i;
  }
  return { head, next, cols, rows, cell };
}

// Calls fn(i) for every particle in cells touched by the circle (a superset of those inside it).
export function eachNear(hash, px, py, radius, fn) {
  const { head, next, cols, rows, cell } = hash;
  const c0 = Math.max(0, Math.floor((px - radius) / cell)), c1 = Math.min(cols - 1, Math.floor((px + radius) / cell));
  const r0 = Math.max(0, Math.floor((py - radius) / cell)), r1 = Math.min(rows - 1, Math.floor((py + radius) / cell));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (let i = head[r * cols + c]; i !== -1; i = next[i]) fn(i);
}

// Push particles inside the radius away from the pointer; returns how many were pushed.
export function pushFrom(s, hash, px, py, radius, strength, jitter = 0) {
  let hit = 0; // jitter 0..1 mixes a random direction into the push (0 = straight away from the pointer)
  eachNear(hash, px, py, radius, (i) => {
    const dx = s.x[i] - px, dy = s.y[i] - py, d2 = dx * dx + dy * dy;
    if (d2 >= radius * radius) return;
    const d = Math.sqrt(d2) || 0.001, f = (1 - d / radius) ** 2 * strength;
    s.vx[i] += ((dx / d) * (1 - jitter) + (Math.random() * 2 - 1) * jitter) * f;
    s.vy[i] += ((dy / d) * (1 - jitter) + (Math.random() * 2 - 1) * jitter) * f; hit++;
  });
  return hit;
}

// One spring + damping step toward home. Snaps settled particles. Returns how many still move.
export function springStep(s, n, k = 0.1, damp = 0.84, eps = 0.05) {
  let moving = 0;
  for (let i = 0; i < n; i++) {
    const ex = s.hx[i] - s.x[i], ey = s.hy[i] - s.y[i];
    s.vx[i] = (s.vx[i] + ex * k) * damp; s.vy[i] = (s.vy[i] + ey * k) * damp;
    s.x[i] += s.vx[i]; s.y[i] += s.vy[i];
    if (Math.abs(ex) < eps && Math.abs(ey) < eps && Math.abs(s.vx[i]) < eps && Math.abs(s.vy[i]) < eps) { s.x[i] = s.hx[i]; s.y[i] = s.hy[i]; s.vx[i] = s.vy[i] = 0; } else moving++;
  }
  return moving;
}

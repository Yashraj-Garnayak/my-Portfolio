// Pure JS mirrors of the GLSL in glass-shader.js (kept import-free so node:test can run them).

export function sdShape(px, py, bx, by, r, squircle = false) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const mx = Math.max(qx, 0);
  const my = Math.max(qy, 0);
  const c = squircle ? Math.pow(Math.pow(mx, 4) + Math.pow(my, 4), 0.25) : Math.hypot(mx, my);
  return c + Math.min(Math.max(qx, qy), 0) - r;
}

// Convex circular bevel: 0 at the rim (d=0), 1 at d>=bevel.
export function bevelHeight(d, bevel) {
  const t = Math.min(Math.max(d / bevel, 0), 1);
  return Math.sqrt(Math.max(1 - (1 - t) * (1 - t), 0));
}

// Unit-amount refraction offset (px per unit refractAmount) for a pixel d px inside the rim,
// with outward normal (nx,ny). Zero past the bevel; points inward (opposite the outward normal).
export function refractOffset(d, nx, ny, bevel, k = 1) {
  if (d >= bevel) return { x: 0, y: 0 };
  const t = Math.min(Math.max(d / bevel, 0), 1);
  const h = bevelHeight(d, bevel);
  const slope = (1 - t) / Math.max(h, 0.05);
  let sx = nx * slope * k;
  let sy = ny * slope * k;
  const len = Math.hypot(sx, sy, 1);
  sx /= len; sy /= len;
  const nz = 1 / len;
  const eta = 1 / 1.45;
  const kk = 1 - eta * eta * (1 - nz * nz);
  const f = eta * nz - Math.sqrt(Math.max(kk, 0)); // GLSL refract() with I = (0,0,-1)
  return { x: f * sx, y: f * sy };
}

export function fresnel(cosTheta) {
  return 0.04 + 0.96 * Math.pow(1 - Math.min(Math.max(cosTheta, 0), 1), 5);
}

export function capLum([r, g, b], cap) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (l <= cap) return [r, g, b];
  const s = cap / l;
  return [r * s, g * s, b * s];
}

// Card pose -> shader rect. bcr: DOMRect-like (left/top or x/y, width, height); w,h: full layout size.
// Returns the CENTRE (x,y) and full size (w,h); the shader halves it.
export function deckRect(bcr, w, h, pose) {
  const left = bcr.left ?? bcr.x ?? 0;
  const top = bcr.top ?? bcr.y ?? 0;
  return {
    x: left + bcr.width / 2,
    y: top + bcr.height / 2,
    w: w * pose.scale,
    h: h * pose.scale * Math.cos(pose.tip),
    ang: pose.turn,
  };
}

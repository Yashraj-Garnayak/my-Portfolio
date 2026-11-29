// Pure maths for the cursor blob: the elastic follow, the squish and the wrap round a control.
export const BLOB = 50;
const STIFFNESS = 92;
const DAMPING = 9.2; // mass 1: under-damped, so the blob overshoots a little, then settles

// one axis of the spring, in small fixed steps so that a long frame cannot blow it up
export function spring(state, target, seconds) {
  let { p, v } = state;
  for (let left = Math.min(seconds, .064); left > 1e-6; left -= .004) {
    const dt = Math.min(left, .004);
    v += (STIFFNESS * (target - p) - DAMPING * v) * dt;
    p += v * dt;
  }
  return { p, v };
}

// stretch along the way to the pointer; dx, dy is the distance the blob still has to go
export function squish(dx, dy) {
  const vx = dx * 1.2;
  const vy = dy * 1.2;
  const s = Math.min(Math.hypot(vx, vy) / 735, .35);
  return { grow: 300 * s, scaleX: 1 + s, scaleY: 1 - 2 * s, angle: s ? Math.atan2(vy, vx) : 0 };
}

export const canWrap = ({ width, height }) => width > 0 && height > 0 && width <= 360 && height <= 120;

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

// the shape round a control, leaning a little towards the pointer
export function wrapShape(rect, x, y) {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  return {
    x: cx + clamp((x - cx) * .12, 10),
    y: cy + clamp((y - cy) * .12, 10),
    w: rect.width + 16,
    h: rect.height + 16,
    r: 12,
  };
}

// a share of the remaining way that is the same at any frame rate (rate = share per 60 Hz frame)
export const share = (rate, seconds) => 1 - (1 - rate) ** (seconds * 60);

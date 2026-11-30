// How far a key tilts toward the pointer: offsets from the key's centre, /9, clamped to +-28 degrees.
const clamp = (v) => Math.max(-28, Math.min(28, v));

export function leanAngles(box, x, y) {
  return {
    ry: clamp((x - box.left - box.width / 2) / 9),
    rx: clamp((box.top + box.height / 2 - y) / 9),
  };
}

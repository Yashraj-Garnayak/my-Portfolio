// The dot-matrix globe on a 2D canvas. Nothing touches the DOM until createGlobe().
import { arc, centreLon, project, vector, visible } from './globe-math.js';

const GOLD = '255, 194, 26';
const SILVER = '214, 215, 220';
export const RADIUS = .4; // sphere radius as a share of the canvas, leaving room for the glow, the arcs and the label
const BANDS = 6;    // dots are drawn in this many brightness steps, one path each
// where the decorative arcs from the first label end; the points are deliberately unnamed
const ENDS = [[40, -74], [-23, -46], [25, 55], [1, 104], [-1, 37]];

/** dots: flat [lat*10, lon*10, ...]. labels: [{ label, lat, lon }]. */
export function createGlobe(canvas, dots, labels, font = 'system-ui') {
  const ctx = canvas.getContext('2d');
  const points = [];
  for (let i = 0; i < dots.length; i += 2) points.push(vector(dots[i] / 10, dots[i + 1] / 10));
  const marks = labels.map((mark) => ({ text: mark.label, at: vector(mark.lat, mark.lon) }));
  const arcs = marks.length ? ENDS.map(([lat, lon]) => arc(marks[0].at, vector(lat, lon))) : [];
  let size = 0;

  function resize(css) {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    size = css;
    canvas.width = canvas.height = Math.round(css * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(seconds) {
    if (!ctx || !size) return;
    const lon0 = centreLon(seconds);
    const c = size / 2;
    const r = size * RADIUS;
    ctx.clearRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(c, c, r * .92, c, c, r * 1.22);
    glow.addColorStop(0, `rgba(${GOLD}, 0)`);
    glow.addColorStop(.28, `rgba(${GOLD}, .22)`);
    glow.addColorStop(1, `rgba(${GOLD}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    const body = ctx.createRadialGradient(c - r * .35, c - r * .4, r * .1, c, c, r);
    body.addColorStop(0, '#14141b');
    body.addColorStop(1, '#0a0a0f');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${GOLD}, .4)`;
    ctx.lineWidth = 1;
    ctx.stroke();

    const dot = Math.max(.7, r * .0085);
    const bands = Array.from({ length: BANDS }, () => []);
    for (const point of points) {
      const [x, y, z] = project(point, lon0);
      if (z > 0) bands[Math.min(BANDS - 1, Math.floor(z * BANDS))].push(c + x * r, c + y * r, dot * (.55 + .45 * z));
    }
    bands.forEach((band, k) => {
      ctx.fillStyle = `rgba(${SILVER}, ${(.12 + .33 * (k / (BANDS - 1))).toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i < band.length; i += 3) {
        ctx.moveTo(band[i] + band[i + 2], band[i + 1]);
        ctx.arc(band[i], band[i + 1], band[i + 2], 0, Math.PI * 2);
      }
      ctx.fill();
    });

    ctx.strokeStyle = `rgba(${GOLD}, .55)`;
    ctx.setLineDash([4, 4]);
    for (const route of arcs) {
      let open = false;
      ctx.beginPath();
      for (const step of route) {
        const p = project(step, lon0);
        if (visible(p)) ctx[open ? 'lineTo' : 'moveTo'](c + p[0] * r, c + p[1] * r);
        open = visible(p);
      }
      ctx.stroke();
      const end = project(route[route.length - 1], lon0);
      if (end[2] > 0) {
        ctx.fillStyle = `rgb(${GOLD})`;
        ctx.fillRect(c + end[0] * r - 2, c + end[1] * r - 2, 4, 4);
      }
    }
    ctx.setLineDash([]);

    // a gold box on a stem, as in docs/design/globe-reference.webp; gone while its place is on the back
    const text = Math.max(11, Math.min(15, size * .026));
    ctx.font = `600 ${text}px ${font}`;
    ctx.textBaseline = 'middle';
    for (const mark of marks) {
      const [x, y, z] = project(mark.at, lon0);
      if (z <= .05) continue;
      const w = ctx.measureText(mark.text).width + text * 1.4;
      const h = text * 2;
      const px = c + x * r;
      const py = c + y * r;
      const left = Math.min(px, size - w - 1);
      const top = py - h - text * 1.3;
      ctx.globalAlpha = Math.min(1, z * 4);
      ctx.fillStyle = `rgb(${GOLD})`;
      ctx.fillRect(px - 1, top + h, 2, py - top - h);
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(17, 17, 22, .9)';
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = `rgb(${GOLD})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(left, top, w, h);
      ctx.fillStyle = '#f2f2f5';
      ctx.fillText(mark.text, left + text * .7, top + h / 2);
      ctx.globalAlpha = 1;
    }
  }

  return { resize, draw };
}

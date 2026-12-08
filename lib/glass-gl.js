import { VERT, FRAG } from './glass-shader.js';

const MAX_CARDS = 8;
const DEF_MAT = {
  panel: { bevel: 28, refract: 18, ca: 0.06, frost: 0, tint: 0 },
  card: { bevel: 18, refract: 12, ca: 0.05, frost: 1.5, tint: 0 },
  fresnel: 0.35, spec: 0.55, textCap: 0.1, radius: { panel: 24, card: 16 }, squircle: false,
};

function gridCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#101012';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#f2f2f2';
  for (let i = 0; i < w; i += 24) x.fillRect(i, 0, 2, h);
  for (let j = 0; j < h; j += 24) x.fillRect(0, j, w, 2);
  return c;
}

export function createGlass(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
  });
  if (!gl) return null;

  const debugGrid = typeof location !== 'undefined' && /glassdebug=grid/.test(location.search);
  const quality = opts.quality ?? 1;
  let dpr = opts.dpr || 1, cssW = canvas.clientWidth, cssH = canvas.clientHeight;
  let mat = DEF_MAT, srcCanvas = null, stopped = false, prog, tex, locs;
  const times = [];
  const dbg = debugGrid && typeof window !== 'undefined'
    ? (window.__glass = { draws: 0, uploads: 0, msP95: 0, stop() { stopped = true; glass.clear(); }, start() { stopped = false; } })
    : null;
  let gridSize = '', gridSrc = null;

  const cardPos = new Float32Array(MAX_CARDS * 4);
  const cardAng = new Float32Array(MAX_CARDS), cardA = new Float32Array(MAX_CARDS), cardH = new Float32Array(MAX_CARDS);

  function compile(type, code) {
    const s = gl.createShader(type);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('glass shader:', gl.getShaderInfoLog(s)); gl.deleteShader(s); return null; }
    return s;
  }

  function init() {
    const v = compile(gl.VERTEX_SHADER, VERT), f = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!v || !f) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, v); gl.attachShader(prog, f);
    gl.linkProgram(prog);
    gl.deleteShader(v); gl.deleteShader(f);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('glass link:', gl.getProgramInfoLog(prog)); return false; }
    locs = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(prog, i).name.replace(/\[0\]$/, '');
      locs[name] = gl.getUniformLocation(prog, name); // plain array name addresses element 0
    }
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.clearColor(0, 0, 0, 0);
    return true;
  }

  if (!init()) return null;

  const onLost = (e) => { e.preventDefault(); glass.lost = true; };
  const onRestored = () => {
    if (!init()) return;
    glass.lost = false;
    glass.resize(cssW, cssH, dpr);
    if (srcCanvas) glass.uploadSource(srcCanvas);
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const glass = {
    lost: false,
    setMaterial(m) { mat = { ...DEF_MAT, ...m, panel: { ...DEF_MAT.panel, ...m.panel }, card: { ...DEF_MAT.card, ...m.card }, radius: { ...DEF_MAT.radius, ...m.radius } }; },
    resize(w, h, d) {
      cssW = w; cssH = h; dpr = d || dpr;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
    },
    uploadSource(src) {
      if (glass.lost) return;
      srcCanvas = src;
      let s = src;
      if (debugGrid) {
        const key = src.width + 'x' + src.height;
        if (key !== gridSize) { gridSize = key; gridSrc = gridCanvas(src.width, src.height); }
        s = gridSrc;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); // reallocates on size change
      gl.generateMipmap(gl.TEXTURE_2D);
      if (dbg) dbg.uploads++;
    },
    draw(fr) {
      if (glass.lost) return;
      glass.clear();
      if (stopped || !fr.panel) return;
      const t0 = performance.now();
      const W = canvas.width, H = canvas.height;
      const cards = (fr.cards || []).slice(0, MAX_CARDS);
      cardPos.fill(0); cardAng.fill(0); cardA.fill(0); cardH.fill(0);
      cards.forEach((c, i) => {
        cardPos.set([c.x, c.y, c.w, c.h], i * 4);
        cardAng[i] = c.ang || 0; cardA[i] = c.a ?? 1; cardH[i] = c.hover || 0;
      });
      const p = fr.panel, M = mat, u = locs;
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.viewport(0, 0, W, H);
      const c = fr.clip; // only clip when the caller asks (row mode); deck cards may leave the panel
      if (c) {
        const x0 = Math.floor(c.x * dpr), x1 = Math.ceil((c.x + c.w) * dpr);
        const y0 = Math.floor(H - (c.y + c.h) * dpr), y1 = Math.ceil(H - c.y * dpr);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
      }
      gl.uniform1i(u.uSrc, 0);
      gl.uniform2f(u.uDev, W, H);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform2f(u.uSrcOff, fr.srcOff[0], fr.srcOff[1]);
      gl.uniform2f(u.uSrcSize, fr.srcSize[0], fr.srcSize[1]);
      gl.uniform4f(u.uPanel, p.x, p.y, p.w, p.h);
      gl.uniform1f(u.uPanelA, p.a ?? 1);
      gl.uniform4fv(u.uCard, cardPos);
      gl.uniform1fv(u.uCardAng, cardAng);
      gl.uniform1fv(u.uCardA, cardA);
      gl.uniform1fv(u.uHover, cardH);
      gl.uniform2f(u.uMouse, fr.mouse[0], fr.mouse[1]);
      gl.uniform1f(u.uLightAng, fr.light);
      gl.uniform4f(u.uPanelM, M.panel.bevel, M.panel.refract, M.panel.ca, M.panel.frost);
      gl.uniform4f(u.uCardM, M.card.bevel, M.card.refract, M.card.ca, M.card.frost);
      gl.uniform2f(u.uTint, M.panel.tint, M.card.tint);
      gl.uniform2f(u.uRadius, M.radius.panel, M.radius.card);
      gl.uniform1f(u.uFresnel, M.fresnel);
      gl.uniform1f(u.uSpec, M.spec);
      gl.uniform1f(u.uTextCap, M.textCap);
      gl.uniform1f(u.uQuality, quality);
      gl.uniform1f(u.uSquircle, M.squircle ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      if (dbg) {
        dbg.draws++;
        times.push(performance.now() - t0);
        if (times.length > 120) times.shift();
        dbg.msP95 = [...times].sort((a, b) => a - b)[Math.floor(times.length * 0.95)] || 0;
      }
    },
    clear() {
      if (glass.lost) return;
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (!glass.lost) { gl.deleteTexture(tex); gl.deleteProgram(prog); }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      if (dbg && window.__glass === dbg) delete window.__glass;
    },
  };
  return glass;
}

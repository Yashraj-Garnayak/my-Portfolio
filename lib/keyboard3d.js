// The 3D skills keyboard. Nothing here touches the page until createKeyboard is called.
// It draws only while something changes, so an idle keyboard costs no frames.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { THEME, capColours, rowCount } from './keyboard-layout.js';

const SIZE = .9;
const HEIGHT = .42;
const PITCH = 1.04;
const REST = HEIGHT / 2 + .1; // centre of a resting cap above the plate
const HOVER_DROP = .35 * HEIGHT;
const PRESS_DROP = .6 * HEIGHT;
const EDGE = .3; // case margin around the keys
const STRIP = 1.05; // extra case on the right for the switch
const CELL = 128;
const ATLAS_COLUMNS = 8;
const TILT = (4 * Math.PI) / 180;
const YAW = (-20 * Math.PI) / 180; // flattens the long board on screen, so the keys come out larger

// every icon and text cap drawn once in white; each key tints its own material
function drawAtlas(keys) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLUMNS * CELL;
  canvas.height = Math.max(4, Math.ceil(keys.length / ATLAS_COLUMNS)) * CELL;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  keys.forEach(({ icon, text }, i) => {
    g.save();
    g.translate((i % ATLAS_COLUMNS) * CELL, Math.floor(i / ATLAS_COLUMNS) * CELL);
    if (icon) {
      const size = text ? 90 : 112;
      g.save();
      g.translate((CELL - size) / 2, text ? 4 : (CELL - size) / 2);
      g.scale(size / icon.vb, size / icon.vb);
      g.fill(new Path2D(icon.d));
      g.restore();
      if (text) {
        g.font = '700 28px system-ui, sans-serif';
        g.fillText(text, CELL / 2, 110, CELL - 8);
      }
    } else {
      g.font = `800 ${text.length > 2 ? 58 : 74}px system-ui, sans-serif`;
      g.fillText(text, CELL / 2, CELL / 2 + 3, CELL - 12);
    }
    g.restore();
  });
  return canvas;
}

function roundedSlab(width, depth, height, radius) {
  const w = width / 2;
  const d = depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-w + radius, -d);
  shape.lineTo(w - radius, -d);
  shape.quadraticCurveTo(w, -d, w, -d + radius);
  shape.lineTo(w, d - radius);
  shape.quadraticCurveTo(w, d, w - radius, d);
  shape.lineTo(-w + radius, d);
  shape.quadraticCurveTo(-w, d, -w, d - radius);
  shape.lineTo(-w, -d + radius);
  shape.quadraticCurveTo(-w, -d, -w + radius, -d);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 4 });
  geometry.rotateX(-Math.PI / 2); // lies flat, from y = 0 up to y = height
  return geometry;
}

/**
 * keys: [{ icon: { d, vb } | null, text, hex }]. Throws when WebGL is not available.
 * onSwitchMove(x, y) reports where the 3D switch is drawn, in CSS pixels of the canvas.
 */
export function createKeyboard(canvas, { skills: keys, columns, mode = 'themed', onHover, onPress, onSwitchMove }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const board = new THREE.Group();
  board.rotation.y = YAW;
  scene.add(board);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);
  camera.position.set(-9, 9.6, 9);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  scene.add(new THREE.HemisphereLight('#ffffff', '#3a3a48', 2.1));
  const sun = new THREE.DirectionalLight('#ffffff', 1.5);
  sun.position.set(-6, 8, -3);
  scene.add(sun);

  const disposables = [];
  const own = (thing) => { disposables.push(thing); return thing; };
  const standard = (color, extra) => own(new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .1, ...extra }));
  const add = (geometry, material, x, y, z, parent = board) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const rows = rowCount(keys.length, columns);
  const width = columns * PITCH;
  const depth = rows * PITCH;
  const caseWidth = width + 2 * EDGE + STRIP;
  const caseDepth = depth + 2 * EDGE;
  const caseX = STRIP / 2;

  // case, plate and a thin gold edge
  add(own(roundedSlab(caseWidth + .08, caseDepth + .08, .06, .3)), standard(THEME.gold, { emissive: THEME.gold, emissiveIntensity: .25 }), caseX, -.12, 0);
  add(own(roundedSlab(caseWidth, caseDepth, .5, .28)), standard('#101014'), caseX, -.42, 0);
  add(own(roundedSlab(width + .12, depth + .12, .02, .16)), standard('#0b0b0e', { roughness: .9 }), 0, .075, 0);

  // one cap shape for all keys, narrower at the top
  const capGeometry = own(new RoundedBoxGeometry(SIZE, HEIGHT, SIZE, 3, .12));
  const position = capGeometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const taper = 1 - .14 * (position.getY(i) / HEIGHT + .5);
    position.setXYZ(i, position.getX(i) * taper, position.getY(i), position.getZ(i) * taper);
  }

  const atlasCanvas = drawAtlas(keys);
  const atlas = own(new THREE.CanvasTexture(atlasCanvas));
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  const atlasRows = atlasCanvas.height / CELL;

  const square = new THREE.PlaneGeometry(.78, .78);
  const outlineGeometry = own(new THREE.EdgesGeometry(square));
  square.dispose();
  const outlineMaterial = own(new THREE.LineBasicMaterial({ color: THEME.gold }));

  const caps = keys.map((key, i) => {
    const group = new THREE.Group();
    group.position.set((i % columns - (columns - 1) / 2) * PITCH, REST, (Math.floor(i / columns) - (rows - 1) / 2) * PITCH);
    board.add(group);
    const material = standard(THEME.cap, { emissive: '#000000' });
    const mesh = add(capGeometry, material, 0, 0, 0, group);
    mesh.userData.index = i;

    const plane = own(new THREE.PlaneGeometry(.66, .66));
    const uv = plane.attributes.uv;
    for (let v = 0; v < uv.count; v++) {
      uv.setXY(v, ((i % ATLAS_COLUMNS) + uv.getX(v)) / ATLAS_COLUMNS, 1 - (Math.floor(i / ATLAS_COLUMNS) + 1 - uv.getY(v)) / atlasRows);
    }
    const ink = own(new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, toneMapped: false }));
    add(plane, ink, 0, HEIGHT / 2 + .004, 0, group).rotation.x = -Math.PI / 2;

    const outline = new THREE.LineSegments(outlineGeometry, outlineMaterial);
    group.add(outline);
    outline.rotation.x = -Math.PI / 2;
    outline.position.y = HEIGHT / 2 + .006;
    outline.visible = false;
    return { key, group, mesh, material, ink, outline, drop: 0, held: false, until: 0, glowUntil: 0 };
  });

  // the slide switch at the back of the right-hand strip, with its gold light
  const switchX = width / 2 + EDGE + STRIP / 2 - .12;
  const switchZ = -depth / 2 + .62;
  add(own(roundedSlab(.46, .92, .1, .22)), standard('#26262e'), switchX, .08, switchZ);
  const knob = add(own(new RoundedBoxGeometry(.36, .2, .4, 2, .08)), standard(THEME.silver, { roughness: .35, metalness: .4 }), switchX, .24, switchZ);
  const led = add(own(new THREE.SphereGeometry(.09, 12, 8)), standard('#4a3a10', { emissive: THEME.gold, emissiveIntensity: 0 }), switchX, .13, switchZ + .78);

  const corners = [];
  for (const x of [caseX - caseWidth / 2 - .04, caseX + caseWidth / 2 + .04]) {
    for (const y of [-.42, REST + HEIGHT / 2]) {
      for (const z of [-caseDepth / 2 - .04, caseDepth / 2 + .04]) corners.push(new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), YAW));
    }
  }

  let current = mode;
  let focused = -1;
  let hovered = -1;
  let down = -1;
  let active = true;
  let raf = 0;
  let last = 0;
  let size = { w: 1, h: 1 };
  const tilt = { x: 0, y: 0, toX: 0, toY: 0 };

  function paint(cap, now) {
    const pressed = cap.held || now < cap.until;
    const glow = now < cap.glowUntil;
    const colours = capColours(cap.key.hex, current);
    const goldCap = pressed && current !== 'brand';
    cap.material.color.set(goldCap ? THEME.gold : colours.cap);
    cap.ink.color.set(goldCap ? THEME.ink : colours.ink);
    const index = cap.mesh.userData.index;
    const lit = pressed || glow || index === hovered || index === focused;
    cap.outline.visible = lit;
    cap.material.emissive.set(pressed || glow ? (current === 'brand' ? colours.cap : THEME.gold) : '#000000');
    cap.material.emissiveIntensity = pressed ? .35 : .22;
    return { pressed, glow, target: pressed ? PRESS_DROP : index === hovered || index === focused ? HOVER_DROP : 0 };
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(64, last ? now - last : 16.7);
    last = now;
    let busy = false;
    for (const cap of caps) {
      const { pressed, glow, target } = paint(cap, now);
      // down in about 100 ms, back up in about 220 ms
      cap.drop = reduced ? target : cap.drop + (target - cap.drop) * (1 - Math.exp(-dt / (target > cap.drop ? 28 : 60)));
      if (Math.abs(target - cap.drop) < .002) cap.drop = target;
      else busy = true;
      if ((pressed && !cap.held) || glow) busy = true;
      cap.group.position.y = REST - cap.drop;
    }
    const on = current === 'brand';
    const knobTo = switchZ + (on ? -.22 : .22);
    knob.position.z = reduced ? knobTo : knob.position.z + (knobTo - knob.position.z) * (1 - Math.exp(-dt / 60));
    if (Math.abs(knobTo - knob.position.z) < .002) knob.position.z = knobTo;
    else busy = true;
    led.material.emissiveIntensity = on ? 1.4 : 0;

    const ease = 1 - .9 ** (dt / 16.7);
    for (const [axis, to] of [['x', 'toX'], ['y', 'toY']]) {
      tilt[axis] += (tilt[to] - tilt[axis]) * ease;
      if (Math.abs(tilt[to] - tilt[axis]) < .0005) tilt[axis] = tilt[to];
      else busy = true;
    }
    board.rotation.set(tilt.x, YAW + tilt.y, 0);

    renderer.render(scene, camera);
    if (busy) wake();
    else last = 0;
  }
  function wake() {
    if (!raf && active) raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    size = { w, h };
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h, false);
    // fit the case, as the fixed camera sees it, into the canvas
    const seen = corners.map((c) => c.clone().applyMatrix4(camera.matrixWorldInverse));
    const xs = seen.map((p) => p.x);
    const ys = seen.map((p) => p.y);
    const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const unit = Math.max((Math.max(...xs) - Math.min(...xs)) / w, (Math.max(...ys) - Math.min(...ys)) / h) * 1.02;
    camera.left = midX - (unit * w) / 2;
    camera.right = midX + (unit * w) / 2;
    camera.top = midY + (unit * h) / 2;
    camera.bottom = midY - (unit * h) / 2;
    camera.updateProjectionMatrix();
    const spot = new THREE.Vector3(switchX, .2, switchZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), YAW).project(camera);
    onSwitchMove?.(((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h);
    wake();
  }

  const raycaster = new THREE.Raycaster();
  const point = new THREE.Vector2();
  const meshes = caps.map((cap) => cap.mesh);
  function pick(event) {
    const box = canvas.getBoundingClientRect();
    point.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    raycaster.setFromCamera(point, camera);
    return raycaster.intersectObjects(meshes, false)[0]?.object.userData.index ?? -1;
  }
  function hover(index) {
    if (index === hovered) return;
    hovered = index;
    canvas.toggleAttribute('data-over', index >= 0);
    onHover?.(index < 0 ? null : index);
    wake();
  }
  function press(index, held = false) {
    const cap = caps[index];
    if (!cap) return;
    cap.held = held;
    cap.until = performance.now() + 110;
    wake();
  }

  const listeners = new AbortController();
  const on = (type, fn) => canvas.addEventListener(type, fn, { passive: true, signal: listeners.signal });
  on('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    if (!reduced) {
      const box = canvas.getBoundingClientRect();
      tilt.toY = ((event.clientX - box.left) / box.width - .5) * 2 * TILT;
      tilt.toX = ((event.clientY - box.top) / box.height - .5) * 2 * TILT;
    }
    hover(pick(event));
    wake();
  });
  on('pointerleave', () => { tilt.toX = tilt.toY = 0; down = -1; hover(-1); wake(); });
  // a click, not a pointerdown: a finger that starts a scroll on the keyboard must not send anything
  on('pointerdown', (event) => { down = pick(event); if (down >= 0) press(down); });
  on('click', (event) => {
    const index = pick(event);
    if (index < 0) return;
    if (index !== down) press(index);
    down = -1;
    onPress?.(index);
  });

  resize();

  return {
    resize,
    press,
    pulse(index) {
      if (!caps[index]) return;
      caps[index].glowUntil = performance.now() + 600;
      wake();
    },
    setMode(next) { current = next; wake(); },
    setFocus(index) { focused = index ?? -1; wake(); },
    setActive(next) {
      active = next;
      last = 0;
      if (active) wake();
      else { cancelAnimationFrame(raf); raf = 0; }
    },
    dispose() {
      active = false;
      cancelAnimationFrame(raf);
      listeners.abort();
      for (const thing of disposables) thing.dispose();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}

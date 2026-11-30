// A procedural server rack after docs/design/server-rack-reference.webp. No post-processing:
// the glow is a few soft additive planes. One unit of space = about 50 cm.
import { LEDS_PER_UNIT, UNITS, groupOf } from './scene-math.js';

const TOP = 2.2; // top face of the cabinet; the feet reach -2.34
export const RACK = { width: 2.46, height: 4.54, topY: TOP, sockets: [[-.5, -.25], [0, -.4], [.5, -.25]] };

const FLASH = .25; // seconds
const GOLD = 0xff7a00;

export function createRack(THREE) {
  const group = new THREE.Group();
  const owned = new Set(); // everything to dispose
  const own = (thing) => { owned.add(thing); return thing; };
  const add = (mesh, parent = group) => { parent.add(mesh); return mesh; };

  function canvasTexture(w, h, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return own(texture);
  }

  const box = own(new THREE.BoxGeometry(1, 1, 1));
  const plane = own(new THREE.PlaneGeometry(1, 1));
  const dummy = new THREE.Object3D();
  // many boxes of one material are one draw call: [x, y, z, width, height, depth]
  function boxes(material, list) {
    const mesh = new THREE.InstancedMesh(box, material, list.length);
    list.forEach(([x, y, z, w, h, d], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    own(mesh);
    return add(mesh);
  }

  // one shape repeated at several places
  function copies(geometry, material, places) {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach(([x, y, z], i) => mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(x, y, z)));
    own(mesh);
    return add(mesh);
  }

  // materials that light up with the power: [material, property, value when off, value when on]
  const powered = [];
  const standard = (options) => own(new THREE.MeshStandardMaterial(options));
  const flat = (options) => own(new THREE.MeshBasicMaterial(options));
  function gold(off, on) {
    const material = flat({ color: off });
    powered.push([material, 'color', new THREE.Color(off), new THREE.Color(on)]);
    return material;
  }
  function glow(map, opacity, color = GOLD) {
    const material = flat({ map, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    powered.push([material, 'opacity', 0, opacity]);
    return material;
  }
  function quad(material, [x, y, z], [w, h], [rx = 0, ry = 0] = []) {
    const mesh = add(new THREE.Mesh(plane, material));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, 1);
    mesh.rotation.set(rx, ry, 0);
    return mesh;
  }

  // soft round spot, and a soft vertical bar (bright in the middle, fading at both ends)
  const spot = canvasTexture(128, 128, (g) => {
    const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fill.addColorStop(0, 'rgba(255,255,255,1)');
    fill.addColorStop(.35, 'rgba(255,255,255,.4)');
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
  });
  const bar = canvasTexture(64, 256, (g) => {
    for (let y = 0; y < 256; y++) {
      const end = Math.min(1, Math.min(y, 255 - y) / 22);
      const fill = g.createLinearGradient(0, 0, 64, 0);
      fill.addColorStop(0, 'rgba(255,255,255,0)');
      fill.addColorStop(.5, `rgba(255,255,255,${end})`);
      fill.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fill;
      g.fillRect(0, y, 64, 1);
    }
  });
  // honeycomb of punched holes
  const mesh = canvasTexture(256, 160, (g, w, h) => {
    g.fillStyle = '#17171c';
    g.fillRect(0, 0, w, h);
    for (let row = 0, y = 7; y < h - 4; row++, y += 9) {
      for (let x = 7 + (row % 2) * 5; x < w - 4; x += 10.4) {
        g.fillStyle = '#5a4a24'; // the lit lower lip of each hole
        g.beginPath(); g.arc(x, y + 1, 4, 0, 7); g.fill();
        g.fillStyle = '#010102';
        g.beginPath(); g.arc(x, y, 3.8, 0, 7); g.fill();
      }
    }
  });

  /* ---------- the cabinet ---------- */
  const shell = standard({ color: 0x0f0f13, roughness: .42, metalness: .35 });
  boxes(shell, [
    [-1.14, 0, 0, .12, 4.24, 1.7], [1.14, 0, 0, .12, 4.24, 1.7], // sides
    [0, 0, -.82, 2.2, 4.24, .06], // back
    [0, 2.12, 0, 2.46, .16, 1.86], [0, -2.1, 0, 2.46, .2, 1.86], // cap and plinth
    [-1.15, 0, .875, .1, 4.1, .07], [1.15, 0, .875, .1, 4.1, .07], // door frame
    [0, 2.0, .875, 2.3, .1, .07], [0, -1.95, .875, 2.3, .1, .07],
  ]);
  const feet = own(new THREE.CylinderGeometry(.11, .13, .14, 16));
  copies(feet, shell, [[-1, .7], [1, .7], [-1, -.7], [1, -.7]].map(([x, z]) => [x, -2.27, z]));
  // the thin warm highlight that catches every edge in the reference
  const edge = own(new THREE.LineBasicMaterial({ color: 0x8a6a28, transparent: true, opacity: .55 }));
  for (const [w, h, d, y] of [[2.462, .162, 1.862, 2.12], [2.462, .202, 1.862, -2.1], [2.402, 4.04, 1.702, -.02]]) {
    const outline = own(new THREE.BoxGeometry(w, h, d));
    add(new THREE.LineSegments(own(new THREE.EdgesGeometry(outline)), edge)).position.y = y;
  }
  const vent = standard({ map: mesh, roughness: .6, metalness: .2, emissive: 0xffffff, emissiveMap: mesh, emissiveIntensity: .45 });
  for (const side of [-1, 1]) quad(vent, [side * 1.202, -1.25, -.12], [.95, .6], [0, side * Math.PI / 2]);
  quad(vent, [0, 2.202, .05], [1.45, .95], [-Math.PI / 2]);
  const ring = own(new THREE.TorusGeometry(.085, .022, 8, 24));
  const socketGold = flat({ color: 0xb98a14 });
  copies(ring.rotateX(Math.PI / 2), socketGold, RACK.sockets.map(([x, z]) => [x, TOP + .02, z]));

  /* ---------- inside: twelve units ---------- */
  function faceplate(g, w, h, lit) {
    g.fillStyle = lit ? '#000' : '#15151a';
    g.fillRect(0, 0, w, h);
    if (lit) { // only the glints that the gold strips throw on the metal
      const glint = g.createLinearGradient(0, 0, w, 0);
      for (const [at, a] of [[0, .9], [.28, .12], [.5, .04], [.72, .12], [1, .9]]) glint.addColorStop(at, `rgba(255,176,0,${a})`);
      g.fillStyle = glint;
      g.fillRect(0, 0, w, 3);
      g.fillRect(0, h - 2, w, 2);
      return;
    }
    g.fillStyle = '#4a4a54'; g.fillRect(0, 0, w, 3);
    g.fillStyle = '#060608'; g.fillRect(0, h - 6, w, 6);
    for (const x of [8, w - 26]) { g.fillStyle = '#25252c'; g.fillRect(x, 8, 18, h - 16); }
    for (let x = 128; x < 356; x += 38) { // drive bays
      g.fillStyle = '#08080a'; g.fillRect(x, 12, 33, h - 24);
      g.fillStyle = '#2b2b33'; g.fillRect(x + 3, 15, 27, 3);
    }
  }
  const face = canvasTexture(512, 64, (g, w, h) => faceplate(g, w, h, false));
  const glints = canvasTexture(512, 64, (g, w, h) => faceplate(g, w, h, true));
  const unitMetal = standard({ map: face, roughness: .5, metalness: .3, emissive: 0xffffff, emissiveMap: glints, emissiveIntensity: 0 });
  powered.push([unitMetal, 'emissiveIntensity', 0, .75]);
  // two thin units under the fan, then the patch panel, then ten more
  const unitY = Array.from({ length: UNITS }, (_, u) => (u < 2 ? 1.47 - u * .17 : .5 - (u - 2) * .232));
  const unitH = (u) => (u < 2 ? .13 : .18);
  boxes(unitMetal, unitY.map((y, u) => [0, y, -.02, 1.84, unitH(u), 1.4]));
  boxes(shell, [[-.97, -.1, .66, .06, 3.6, .06], [.97, -.1, .66, .06, 3.6, .06]]); // rails

  // LEDs: a pair on the left of each unit, four on the right
  const ledX = [-.8, -.72, .5, .58, .72, .8];
  const count = UNITS * LEDS_PER_UNIT;
  const leds = Array.from({ length: count }, (_, i) => {
    const unit = Math.floor(i / LEDS_PER_UNIT);
    const k = i % LEDS_PER_UNIT;
    const noise = (n) => (Math.sin((i + 1) * n) * 43758.5453) % 1;
    return {
      unit, x: ledX[k], y: unitY[unit] + (k % 2 ? -.012 : .012),
      rate: 1.5 + 4.5 * Math.abs(noise(12.9898)), phase: Math.abs(noise(78.233)), idle: Math.abs(noise(39.425)),
    };
  });
  const ledMesh = own(new THREE.InstancedMesh(box, flat({ color: 0xffffff, toneMapped: false }), count));
  const haloMaterial = flat({ map: spot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .85 });
  const halos = own(new THREE.InstancedMesh(plane, haloMaterial, count));
  leds.forEach((led, i) => {
    dummy.position.set(led.x, led.y, .69);
    dummy.scale.set(.065, .04, .012);
    dummy.updateMatrix();
    ledMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.z = .705;
    dummy.scale.set(.32, .2, 1);
    dummy.updateMatrix();
    halos.setMatrixAt(i, dummy.matrix);
    ledMesh.setColorAt(i, new THREE.Color(0));
    halos.setColorAt(i, new THREE.Color(0));
  });
  add(ledMesh);
  add(halos);

  /* ---------- patch panel and its four cable loops ---------- */
  boxes(unitMetal, [[0, 1.12, .0, 1.84, .1, 1.38], [-.08, .955, -.02, 1.68, .07, 1.34]]);
  boxes(gold(0x1c1503, 0xe29d00), [
    [-.12, 1.062, .685, 1.5, .014, .012],
    ...Array.from({ length: 11 }, (_, i) => [-.72 + i * .075, 1.125, .692, .042, .026, .008]),
  ]);
  const cableSkin = standard({ color: 0xb86a08, roughness: .38, metalness: .25, emissive: 0xff8c00, emissiveIntensity: .04 });
  powered.push([cableSkin, 'emissiveIntensity', .04, .5]);
  for (let i = 0; i < 4; i++) {
    const y = .925 - i * .052;
    const x = .16 + i * .17;
    const path = new THREE.CatmullRomCurve3([
      [-.93, y, .74], [-.45, y - .004, .75], [x - .16, y, .76], [x + .07, y + .015, .79],
      [x + .17, y + .12, .82], [x + .11, y + .235, .81], [x - .02, y + .25, .76], [x - .07, y + .215, .68],
    ].map((p) => new THREE.Vector3(...p)));
    add(new THREE.Mesh(own(new THREE.TubeGeometry(path, 64, .021, 7)), cableSkin));
  }
  boxes(shell, [[-.58, .85, .79, .022, .22, .02], [-.12, .85, .795, .022, .22, .02]]); // cable ties

  /* ---------- the top fan, seen through the glass ---------- */
  const grille = canvasTexture(256, 256, (g) => {
    g.translate(128, 128);
    const heat = g.createRadialGradient(0, 0, 20, 0, 0, 126);
    heat.addColorStop(0, '#fff0a8');
    heat.addColorStop(.55, '#ffc414');
    heat.addColorStop(1, '#a86a00');
    g.fillStyle = heat;
    g.beginPath(); g.arc(0, 0, 124, 0, 7); g.fill();
    g.strokeStyle = '#171004';
    g.lineWidth = 7;
    for (const r of [50, 76, 102]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.lineWidth = 9;
    for (let a = 0; a < 7; a++) {
      g.rotate((Math.PI * 2) / 7);
      g.beginPath(); g.moveTo(20, 0); g.quadraticCurveTo(76, 6, 122, 40); g.stroke();
    }
    g.fillStyle = '#100b03';
    g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill();
  });
  const tilt = add(new THREE.Group());
  tilt.position.set(0, 1.77, .42);
  tilt.rotation.x = -1.02;
  const fanMaterial = flat({ map: grille, color: 0x201804, transparent: true });
  powered.push([fanMaterial, 'color', new THREE.Color(0x201804), new THREE.Color(0xffffff)]);
  const fan = add(new THREE.Mesh(own(new THREE.CircleGeometry(.44, 48)), fanMaterial), tilt);
  add(new THREE.Mesh(own(new THREE.TorusGeometry(.47, .022, 8, 48)), gold(0x1a1303, 0xc98c00)), tilt);
  quad(glow(spot, .5), [0, 1.8, .66], [1.7, .5]);

  /* ---------- gold light: strips, handle, base ---------- */
  const strip = gold(0x241b05, 0xff9d00);
  boxes(strip, [
    [-1.035, -.03, .895, .034, 3.76, .02], [1.035, -.03, .895, .034, 3.76, .02], // inside the door
    [-1.206, -.02, .8, .012, 3.98, .03], [1.206, -.02, .8, .012, 3.98, .03], // front edge, seen from the sides
    [0, -1.84, .9, 1.78, .028, .016], // under the last unit
    [0, -2.212, .86, 2.12, .03, .035], [-1.14, -2.212, 0, .03, .03, 1.62], [1.14, -2.212, 0, .03, .03, 1.62], // base
  ]);
  boxes(gold(0x120d02, 0x7a5300), [[0, 1.948, .912, 2.1, .008, .006], [0, -1.9, .912, 2.1, .008, .006]]);
  const haze = glow(bar, .5);
  for (const x of [-1.035, 1.035]) quad(haze, [x, -.03, .915], [.26, 4.0]);
  for (const side of [-1, 1]) quad(haze, [side * 1.215, -.02, .8], [.22, 4.1], [0, side * Math.PI / 2]);
  const underHaze = quad(glow(spot, .75), [0, -2.22, .9], [2.7, .2]);
  underHaze.renderOrder = 2;

  // the door handle: a rounded loop on the left
  const loop = [];
  const R = .06;
  for (const [cx, cy, from] of [[.02, .19, 0], [-.02, .19, 1], [-.02, -.19, 2], [.02, -.19, 3]]) {
    for (let s = 0; s <= 6; s++) {
      const a = ((from + s / 6) * Math.PI) / 2;
      loop.push(new THREE.Vector3(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 0));
    }
  }
  const handle = add(new THREE.Mesh(own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'catmullrom', .1), 80, .027, 8, true)), gold(0x2a1f05, 0xffcb2e)));
  handle.position.set(-1.14, .08, .96);
  quad(glow(spot, .45), [-1.14, .08, .955], [.5, .85]);

  // glass door: nearly clear, with two faint diagonal reflections
  const sheen = canvasTexture(256, 512, (g, w, h) => {
    const fill = g.createLinearGradient(0, 0, w, h * .55);
    for (const [at, a] of [[0, 0], [.3, 0], [.42, .045], [.5, .008], [.66, .03], [.72, 0], [1, 0]]) fill.addColorStop(at, `rgba(255,240,205,${a})`);
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
  });
  quad(flat({ map: sheen, transparent: true, depthWrite: false }), [0, .02, .9], [2.2, 3.9]);

  /* ---------- the floor: a pool of light and the strips' reflections ---------- */
  quad(glow(spot, .42), [0, -2.35, .45], [4.1, 3.4], [-Math.PI / 2]).renderOrder = 1;
  const mirror = glow(bar, .32);
  for (const x of [-1.035, 1.035]) quad(mirror, [x, -2.62, .95], [.2, .62]);
  quad(glow(spot, .3), [0, -2.5, 1], [2.3, .34]);

  /* ---------- lights: they come with the rack, so the rest of the scene needs none ---------- */
  add(new THREE.HemisphereLight(0x9a9aa8, 0x0a0806, .9));
  const key = add(new THREE.DirectionalLight(0xdfe3ff, 1.1));
  key.position.set(-3, 5, 4);
  const rim = add(new THREE.DirectionalLight(0xffb52e, .9));
  rim.position.set(5, 2, -1.5);
  const inner = add(new THREE.PointLight(0xffa800, 0, 4, 1.4));
  inner.position.set(0, 1.5, 1.05);
  powered.push([inner, 'intensity', 0, 1.6]);
  const low = add(new THREE.PointLight(0xffa800, 0, 4, 1.4));
  low.position.set(0, -2.0, 1.4);
  powered.push([low, 'intensity', 0, 1.8]);

  const litSince = []; // per entry: when it was reached
  const colour = new THREE.Color();
  const amber = new THREE.Color(0xff8a00);
  const bright = new THREE.Color(0xffa61c);
  const white = new THREE.Color(0xfff6d8);
  const dead = new THREE.Color(0x17140d);
  let spun = null;

  /** state: { power: 0..1, reached: [boolean per journey entry] }. t in seconds. */
  function update(state, t) {
    const { power } = state;
    for (const [target, name, off, on] of powered) {
      if (name === 'color') target.color.lerpColors(off, on, power);
      else target[name] = off + (on - off) * power;
    }
    fan.rotation.z -= Math.min(.05, spun === null ? 0 : t - spun) * 5 * power;
    spun = t;
    state.reached.forEach((on, k) => {
      if (!on || power <= 0) litSince[k] = undefined;
      else litSince[k] ??= t;
    });
    leds.forEach((led, i) => {
      const since = state.reached.length ? litSince[groupOf(led.unit, state.reached.length)] : undefined;
      let halo = 0;
      if (since !== undefined) {
        const flash = Math.max(0, 1 - (t - since) / FLASH);
        const on = (t * led.rate + led.phase) % 1 < .62;
        colour.copy(on ? bright : amber).multiplyScalar(on ? 1 : .22).lerp(white, flash);
        halo = Math.max(on ? 1 : .12, flash);
      } else {
        // powered but not reached: a few steady dim lights
        const idle = led.idle > .4 ? .2 : .06;
        colour.copy(dead).lerp(amber, idle * power);
        halo = led.idle > .4 ? .05 * power : 0;
      }
      ledMesh.setColorAt(i, colour);
      halos.setColorAt(i, colour.multiplyScalar(halo));
    });
    ledMesh.instanceColor.needsUpdate = true;
    halos.instanceColor.needsUpdate = true;
  }

  return { group, update, dispose: () => owned.forEach((thing) => thing.dispose()) };
}

const CABLE_URL = { body: '/rack/cable-body.webp', tip: '/rack/cable-tip.webp' };

/** The old cylinder cables, kept as the fallback if the two pictures do not load. Adds their meshes to each cable group. */
function addCylinderCables(THREE, cables, own) {
  // woven thread: two crossing diagonal bands (whole numbers of them, so it tiles), grey to silver like source/render.py's braided_sheath
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const along = (x + y) / 128;
      const around = (x - y) / 128;
      const weave = Math.abs(Math.sin(Math.PI * 2 * along)) * (.35 + .65 * Math.abs(Math.sin(Math.PI * 2 * around)));
      const v = Math.round(255 * (.35 + .65 * Math.min(1, weave / .75)));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  const braid = own(new THREE.CanvasTexture(canvas));
  braid.wrapS = braid.wrapT = THREE.RepeatWrapping;
  braid.repeat.set(3, 120); // chunky threads so the weave reads at 12-25 px: 3 tiles around (whole number: no seam), 120 along
  braid.colorSpace = THREE.SRGBColorSpace;
  braid.anisotropy = 4;
  const jacket = own(new THREE.MeshPhysicalMaterial({ color: 0xe0e0e0, emissive: 0x5c5c5c, map: braid, bumpMap: braid, bumpScale: 2.5, roughness: .62, metalness: 0, sheen: .35, sheenRoughness: .4 }));
  const gold = own(new THREE.MeshStandardMaterial({ color: 0xffc83b, roughness: .24, metalness: .5, emissive: 0x6b4700 }));
  const neon = own(new THREE.MeshBasicMaterial({ color: 0xffd34a, toneMapped: false }));
  // cheap glow: a wider, fainter additive shell around the sleeve, which stays lit whatever the power
  const halo = own(new THREE.MeshBasicMaterial({ color: 0xffba0a, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const parts = [
    [own(new THREE.CylinderGeometry(.06, .06, 40, 16, 1, true)), jacket, 20.22],
    [own(new THREE.CylinderGeometry(.068, .068, .22, 14)), gold, .11],
    [own(new THREE.CylinderGeometry(.075, .075, .45, 16)), neon, .445], // long lit tube, .22 to .67
    [own(new THREE.ConeGeometry(.075, .12, 16)), neon, .73], // tapered tip on top
    [own(new THREE.CylinderGeometry(.15, .15, .6, 16)), halo, .52],
  ];
  for (const cable of cables) {
    for (const [geometry, material, y] of parts) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = y;
      mesh.frustumCulled = false;
      cable.add(mesh);
    }
  }
}

/**
 * Three cables like the hero's: braided silver sheath, gold ferrule, glowing neon sleeve, drawn by source/rack_cable.py
 * as two pictures (public/rack, 256 px per unit). Each is two camera-facing planes (lib/scene.js turns the group to the
 * camera every frame): a long repeating body and a tip at the lower end. Each one's lowest point is its origin; they
 * run far up, off the screen. If a picture fails to load, the cylinder cables are used instead.
 */
export function createCables(THREE) {
  const group = new THREE.Group();
  const owned = [];
  const own = (thing) => { owned.push(thing); return thing; };
  const cables = RACK.sockets.map(([x, z]) => {
    const cable = new THREE.Group();
    cable.position.set(x, RACK.topY, z);
    group.add(cable);
    return cable;
  });
  let dead = false;
  const load = (url) => new Promise((resolve, reject) => {
    const texture = own(new THREE.TextureLoader().load(url, () => resolve(texture), undefined, reject));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.premultiplyAlpha = true; // so the clear edge pixels do not darken when the picture is shrunk
    texture.anisotropy = 4;
  });
  Promise.all([load(CABLE_URL.body), load(CABLE_URL.tip)]).then(([body, tip]) => {
    if (dead) return;
    body.wrapS = body.wrapT = THREE.RepeatWrapping;
    body.repeat.set(1, 20); // the tile is 2 units tall; the body is 40
    const flat = (map) => own(new THREE.MeshBasicMaterial({ map, transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false }));
    // cheap glow: a faint additive shell round the sleeve, which stays lit whatever the power
    const halo = own(new THREE.MeshBasicMaterial({ color: 0xffba0a, transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    // pictures are 256 px per unit: the body is 64 wide, the tip 128 square with the ferrule's back at .25 and its nose on the origin
    const parts = [
      [own(new THREE.CylinderGeometry(.1, .1, .3, 16)), halo, .09, 1],
      [own(new THREE.PlaneGeometry(.25, 40)), flat(body), .245 + 20, 2],
      [own(new THREE.PlaneGeometry(.5, .5)), flat(tip), .082, 3],
    ];
    for (const cable of cables) {
      for (const [geometry, material, y, order] of parts) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.y = y;
        mesh.renderOrder = order;
        mesh.frustumCulled = false;
        cable.add(mesh);
      }
    }
  }).catch(() => {
    if (!dead) addCylinderCables(THREE, cables, own);
  });
  return { group, cables, dispose: () => { dead = true; owned.forEach((thing) => thing.dispose()); } };
}

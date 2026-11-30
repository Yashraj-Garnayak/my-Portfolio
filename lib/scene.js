// The one WebGL canvas behind the page. It draws the server rack beside the journey (lib/rack.js)
// or the ring of particles behind the contact form, never both.
import { cablesAt, presence, reached, ringPoints } from './scene-math.js';
import { RACK, createCables, createRack } from './rack.js';

const VERTEX = `
attribute float seed;
uniform float uTime, uSize, uAlpha;
varying float vGold, vAlpha;

void main() {
  float a = uTime * .09;
  vec3 p = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a));
  p = vec3(p.x, p.y * .92 - p.z * .39, p.y * .39 + p.z * .92);
  p += .06 * vec3(sin(uTime + seed * 40.0), cos(uTime * .8 + seed * 70.0), sin(uTime * .6 + seed * 20.0));
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = uSize * (.55 + seed) / -view.z;
  vGold = step(.68, seed);
  vAlpha = uAlpha * (.45 + .55 * fract(seed * 13.0));
}`;

const FRAGMENT = `
varying float vGold, vAlpha;
void main() {
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  vec3 colour = mix(vec3(.84, .85, .87), vec3(1.0, .76, .10), vGold);
  gl_FragColor = vec4(colour, smoothstep(.5, .1, d) * vAlpha);
}`;

const FOV = 45;
const DISTANCE = 15;
const EYE = 4.4; // camera height: looking level, so the cables stay dead vertical, yet the top is in view
const YAW = (-24 * Math.PI) / 180;
const SWAY = (5 * Math.PI) / 180;

export function startScene(THREE, host) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    return () => {}; // no WebGL: the page keeps its one-column journey and has no ring
  }
  renderer.setClearColor(0x000000, 0);
  const wide = matchMedia('(min-width: 1000px) and (orientation: landscape)');
  const camera = new THREE.PerspectiveCamera(FOV, 1, .1, 100);

  const count = wide.matches ? 9000 : 3500;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(ringPoints(count), 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: count }, Math.random), 1));
  const uniforms = { uTime: { value: 0 }, uSize: { value: 40 }, uAlpha: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; // the shader moves the points, so three.js cannot know their bounds
  const ringScene = new THREE.Scene();
  ringScene.add(points);

  const rack = createRack(THREE);
  const cables = createCables(THREE);
  const stand = new THREE.Group();
  stand.add(rack.group, cables.group);
  const rackScene = new THREE.Scene();
  rackScene.add(stand);
  host.append(renderer.domElement);
  document.documentElement.classList.add('rack'); // app/journey.css makes room for the rack

  const journey = document.getElementById('journey');
  const about = document.getElementById('about');
  const contact = document.getElementById('contact');
  const slot = journey?.querySelector('.rack-slot');
  const entries = [...(journey?.querySelectorAll('.timeline > li') ?? [])];
  const pointer = { x: 0 };
  const socket = new THREE.Vector3();
  let width = 0;
  let height = 0;
  let sway = 0;
  let raf = 0;
  let near = false; // the journey or the contact section is on screen; otherwise scrolling does no work here
  let drawn = false; // the canvas holds a picture, so the next frame must clear it

  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    uniforms.uSize.value = height * dpr * .078;
    wake();
  }

  function drawRing(alpha, time) {
    camera.position.set(0, 0, DISTANCE);
    camera.aspect = width / height;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    uniforms.uTime.value = time;
    uniforms.uAlpha.value = alpha * .32 * (wide.matches ? 1 : .6); // dim: the ring runs behind the form labels
    renderer.render(ringScene, camera);
  }

  function drawRack(top, box, time) {
    const perUnit = height / (2 * Math.tan((FOV * Math.PI) / 360) * DISTANCE); // CSS px per world unit at the rack
    // 85% of the slot's height, or less if the slot is narrow (the turned cabinet is about 3.1 wide)
    const scale = Math.min((box.height * .85) / (RACK.height * 1.08), (box.width * .94) / 3.1) / perUnit;
    stand.scale.setScalar(scale);
    stand.position.y = .06 * scale; // the feet and the floor glow hang below the middle
    sway += (pointer.x * 2 * SWAY - sway) * .06;
    stand.rotation.y = YAW + sway;

    // a lens shift puts the rack on the slot, so it is never seen from off to one side
    camera.position.set(0, EYE, DISTANCE);
    camera.aspect = width / height;
    camera.setViewOffset(width, height,
      width / 2 - (box.left + box.width / 2),
      height / 2 + EYE * perUnit - (box.top + box.height / 2), width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const { drop, power } = cablesAt(top, height);
    stand.updateMatrixWorld();
    const tip = top - 60; // above the journey, where the opaque work section hides the plugs
    cables.cables.forEach((cable, i) => {
      const [x, z] = RACK.sockets[i];
      socket.set(x, RACK.topY, z).applyMatrix4(stand.matrixWorld);
      cable.rotation.y = Math.atan2(camera.position.x - socket.x, camera.position.z - socket.z) - stand.rotation.y; // the cable pictures are flat: face the camera
      const depth = DISTANCE - socket.z;
      const y = ((1 - socket.project(camera).y) / 2) * height; // the socket on screen, px
      const lift = Math.max(0, y - tip) / ((perUnit * DISTANCE * scale) / depth);
      cable.position.y = RACK.topY + lift * (1 - drop);
    });
    rack.update({ power, reached: entries.map((li) => reached(li.getBoundingClientRect().top, height)) }, time);

    const left = Math.max(0, box.left - 40);
    renderer.setScissor(left, 0, Math.min(width, box.right + 40) - left, height);
    renderer.setScissorTest(true);
    renderer.render(rackScene, camera);
    renderer.setScissorTest(false);
  }

  // runs only while the rack or the ring is on screen
  function frame(now) {
    raf = 0;
    if (drawn) {
      renderer.setScissorTest(false);
      renderer.clear();
      drawn = false;
    }
    const box = slot?.getBoundingClientRect();
    const top = journey?.getBoundingClientRect().top ?? Infinity;
    // the about panel slides over the journey: once it covers the screen the rack is not drawn
    if (box?.width && top < height && (about?.getBoundingClientRect().top ?? 1) > 0 && box.bottom > 0) {
      drawRack(top, box, now / 1000);
      drawn = true;
    } else {
      const alpha = contact ? presence(contact.getBoundingClientRect().top, height) : 0;
      if (alpha <= 0) return;
      drawRing(alpha, now / 1000);
      drawn = true;
    }
    wake();
  }
  function wake() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  }
  // scrolling wakes the loop only while a section that draws is on screen; leaving wakes it once more to clear
  const onScreen = new Set();
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target);
    near = onScreen.size > 0;
    wake();
  });
  for (const el of [journey, contact]) if (el) watch.observe(el);
  const onScroll = () => { if (near) wake(); };
  const move = (event) => { pointer.x = event.clientX / innerWidth - .5; };

  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  addEventListener('scroll', onScroll, options);
  addEventListener('resize', resize, options);
  addEventListener('pointermove', move, options);
  document.addEventListener('visibilitychange', wake, options);
  resize();

  return () => {
    listeners.abort();
    watch.disconnect();
    cancelAnimationFrame(raf);
    document.documentElement.classList.remove('rack');
    rack.dispose();
    cables.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // Strict Mode starts the scene twice: free the first context at once
    renderer.domElement.remove();
  };
}

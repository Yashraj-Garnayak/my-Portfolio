// Project pages: the walkthrough player and the tilting 3D badges.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// How far through the walkthrough: which step, and how much of it has played (0 to 1).
function stepAt(ms, count, stepMs) {
  const at = Math.min(Math.max(ms, 0), count * stepMs);
  const step = Math.min(count - 1, Math.floor(at / stepMs));
  return { step, part: Math.min(1, at / stepMs - step), over: at >= count * stepMs };
}

for (const player of document.querySelectorAll('.player')) {
  const nodes = [...player.querySelectorAll('.flow li')];
  const segments = [...player.querySelectorAll('.seg')];
  const caption = player.querySelector('.caption');
  const play = player.querySelector('.play');
  const count = player.querySelector('.count');
  const stepMs = Number(player.dataset.seconds) * 1000;
  let time = 0;
  let last = null; // set while playing
  let wanted = !reduced.matches; // false once the visitor pauses
  let shownStep = -1;

  const draw = () => {
    const { step, part } = stepAt(time, nodes.length, stepMs);
    segments.forEach((s, i) => s.style.setProperty('--fill', i < step ? 1 : i === step ? (last === null && part === 0 ? 1 : part) : 0));
    if (step === shownStep) return;
    shownStep = step;
    nodes.forEach((node, i) => {
      node.classList.toggle('done', i < step);
      node.classList.toggle('now', i === step);
    });
    segments.forEach((s, i) => s.setAttribute('aria-current', i === step ? 'step' : 'false'));
    caption.textContent = nodes[step].querySelector('.say').textContent;
    count.textContent = `${step + 1} / ${nodes.length}`;
  };
  const label = () => {
    play.textContent = last === null ? '▶' : '❚❚';
    play.setAttribute('aria-label', last === null ? 'Play' : 'Pause');
    // screen readers hear captions only when the visitor steps through by hand
    caption.setAttribute('aria-live', last === null ? 'polite' : 'off');
  };
  const tick = (now) => {
    if (last === null) return;
    time += now - last.at;
    last.at = now;
    if (stepAt(time, nodes.length, stepMs).over) time = 0; // loops like a short video
    draw();
    requestAnimationFrame(tick);
  };
  const start = () => {
    if (last !== null) return;
    last = { at: performance.now() };
    label();
    requestAnimationFrame(tick);
  };
  const pause = () => {
    last = null;
    label();
  };
  const jump = (step) => {
    wanted = false;
    pause();
    time = ((step + nodes.length) % nodes.length) * stepMs;
    draw();
  };

  play.addEventListener('click', () => {
    wanted = last === null;
    if (wanted) start();
    else pause();
  });
  player.querySelector('.prev').addEventListener('click', () => jump(shownStep - 1));
  player.querySelector('.next').addEventListener('click', () => jump(shownStep + 1));
  segments.forEach((segment, i) => segment.addEventListener('click', () => jump(i)));
  // plays only while it is on screen
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) pause();
    else if (wanted) start();
  }, { threshold: .35 }).observe(player);
  draw();
  label();
}

// The badges lean toward the pointer.
const badges = document.querySelector('.badges');
if (badges) {
  badges.addEventListener('pointermove', (event) => {
    if (reduced.matches) return;
    for (const medal of badges.querySelectorAll('.medal')) {
      const box = medal.getBoundingClientRect();
      const clamp = (v) => Math.max(-28, Math.min(28, v));
      medal.style.setProperty('--ry', `${clamp((event.clientX - box.left - box.width / 2) / 9)}deg`);
      medal.style.setProperty('--rx', `${clamp((box.top + box.height / 2 - event.clientY) / 9)}deg`);
    }
  });
  badges.addEventListener('pointerleave', () => {
    for (const medal of badges.querySelectorAll('.medal')) medal.removeAttribute('style');
  });
}

console.assert(stepAt(0, 5, 4000).step === 0 && stepAt(8500, 5, 4000).step === 2 && stepAt(19999, 5, 4000).step === 4, 'walkthrough steps');
console.assert(stepAt(20000, 5, 4000).over && !stepAt(19999, 5, 4000).over && stepAt(2000, 5, 4000).part === .5, 'walkthrough end');

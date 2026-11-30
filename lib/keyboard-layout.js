// Pure rules for the skills keyboard: grid, shortcuts, VPC groups and cap colours. No imports, no DOM.
export const WIDE_COLUMNS = 10;
export const NARROW_COLUMNS = 6;
export const REPEAT_MS = 250;

export const THEME = { cap: '#16161c', silver: '#d6d7dc', gold: '#ffc21a', ink: '#07070a', paper: '#e9e9ee', white: '#ffffff' };

// the three letter rows of a QWERTY keyboard, matched by event.code so any layout works
export const SHORTCUTS = [
  ...[...'QWERTYUIOP'].map((c) => ({ code: `Key${c}`, label: c })),
  ...[...'ASDFGHJKL'].map((c) => ({ code: `Key${c}`, label: c })), { code: 'Semicolon', label: ';' },
  ...[...'ZXCVBNM'].map((c) => ({ code: `Key${c}`, label: c })),
  { code: 'Comma', label: ',' }, { code: 'Period', label: '.' }, { code: 'Slash', label: '/' },
];

// what a key shows; a skill added to site.json later gets a text cap in VPC B
export function skillInfo(skill, table) {
  if (Object.hasOwn(table, skill)) return table[skill];
  const words = skill.replace(/\(.*?\)/g, '').trim().split(/[\s-]+/);
  const text = words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 3).toUpperCase() : words[0].slice(0, 4);
  return { icon: null, text, hex: THEME.silver, group: 'b' };
}

// project-page badge names that stand for a skill under another name
const BADGE_ALIASES = {
  Kubernetes: 'Kubernetes manifests',
  'PostgreSQL on Azure (basic)': 'Azure Database for PostgreSQL (basic)',
  'Claude and MCP': 'Claude',
};

// what a project-page badge shows: the table's icon and brand colour, or its two-letter mark on a silver key
export function badgeKey({ name, mark }, table) {
  const own = (k) => Object.hasOwn(table, k) ? table[k] : undefined;
  const info = own(name) ?? own(BADGE_ALIASES[name]);
  return info ? { icon: info.icon, hex: info.hex, text: info.text ?? mark } : { icon: null, text: mark, hex: THEME.silver };
}

export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

export function capColours(hex, mode) {
  if (mode !== 'brand') return { cap: THEME.cap, ink: THEME.silver };
  const light = luminance(hex);
  // .04 and not .08: only the black marks need a light cap, Trivy's deep blue (.05) still reads on the case
  if (light < .04) return { cap: THEME.paper, ink: THEME.ink };
  return { cap: hex, ink: light > .6 ? THEME.ink : THEME.white };
}

export const rowCount = (count, columns) => Math.ceil(count / columns);

// where an arrow key moves the focus; the same index when there is nothing that way
export function moveFocus(index, key, columns, count) {
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[key];
  const next = index + (step ?? 0);
  return next >= 0 && next < count ? next : index;
}

export const isTypingTarget = (el) => !!el && (el.isContentEditable === true || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// the key a physical keypress stands for, or -1 when it must be left alone
export function shortcutIndex(event, count) {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || isTypingTarget(event.target)) return -1;
  const index = SHORTCUTS.findIndex((s) => s.code === event.code);
  return index < count ? index : -1;
}

export function throttle(ms) {
  const last = new Map();
  return (key, now) => {
    if (now - (last.get(key) ?? -Infinity) < ms) return false;
    last.set(key, now);
    return true;
  };
}

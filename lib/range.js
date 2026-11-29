// Pure checks for the media route. Keep this file import-free: tests load it as a data: URL.

/**
 * A single "bytes=a-b", "bytes=a-" or "bytes=-n" range.
 * null: send the whole file (no header, or one we ignore, such as several ranges).
 * 'unsatisfiable': answer 416.
 */
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return null;
  const [, from, to] = match;
  if (from === '') {
    const length = Number(to);
    if (length === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - length), end: size - 1 };
  }
  const start = Number(from);
  if (to !== '' && Number(to) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: to === '' ? size - 1 : Math.min(Number(to), size - 1) };
}

/** The lower-cased extension if slug and file are safe to look up, otherwise null. */
export function mediaExtension(slug, file, types) {
  if (typeof slug !== 'string' || typeof file !== 'string' || !/^[a-z0-9-]+$/.test(slug)) return null;
  // a plain basename: no separators, control characters or dotfiles (which also rules out "." and "..")
  if (file.startsWith('.') || /[/\\\x00-\x1f\x7f]/.test(file)) return null;
  const dot = file.lastIndexOf('.');
  const extension = file.slice(dot).toLowerCase();
  return dot > 0 && Object.hasOwn(types, extension) ? extension : null;
}

/** Is the (already resolved) target below the (already resolved) root? */
export function isInside(root, target, separator = '/') {
  return target.startsWith(root.endsWith(separator) ? root : root + separator);
}

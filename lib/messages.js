// Contact form rules. Keep this file import-free: tests load it as a data: URL.
export const LIMITS = { name: 100, email: 200, message: 2000 };

/** @param {(key: string) => unknown} read returns one submitted field */
export function validateMessage(read) {
  const values = {};
  const errors = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    const raw = read(key);
    // browsers send line breaks as CRLF but count them as one character against maxlength
    values[key] = typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').trim() : '';
    if (!values[key]) errors[key] = `Please enter your ${key === 'email' ? 'email address' : key}.`;
    else if (values[key].length > max) errors[key] = `Please use at most ${max} characters.`;
  }
  if (!errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Please enter a valid email address.';
  return { values, errors, ok: Object.keys(errors).length === 0 };
}

// shortcut: one in-memory counter for all visitors (resets on restart, and one sender can use it up);
// use a per-client limit behind a trusted proxy if spam becomes a problem.
export function createLimiter(max, windowMs) {
  let times = [];
  return (now = Date.now()) => {
    times = times.filter((t) => now - t < windowMs);
    if (times.length >= max) return false;
    times.push(now);
    return true;
  };
}

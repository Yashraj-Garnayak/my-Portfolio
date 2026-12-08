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
    // line breaks in a name or email could inject mail headers
    if (key !== 'message' && /[\r\n]/.test(typeof raw === 'string' ? raw.trim() : '')) errors[key] = 'Please use a single line.';
    else if (!values[key]) errors[key] = `Please enter your ${key === 'email' ? 'email address' : key}.`;
    else if (values[key].length > max) errors[key] = `Please use at most ${max} characters.`;
  }
  if (!errors.email && !/^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/.test(values.email)) errors.email = 'Please enter a valid email address.';
  return { values, errors, ok: Object.keys(errors).length === 0 };
}

// shortcut: trusts proxy headers; correct on Vercel only. Behind another host, read the IP your proxy sets.
/** Per-visitor key from request headers: first x-forwarded-for hop, else x-real-ip, else 'local'. @param {(name: string) => string | null} get */
export function clientKey(get) {
  const ip = (get('x-forwarded-for') || '').split(',')[0].trim() || (get('x-real-ip') || '').trim();
  return /^[\w.:%-]{1,64}$/.test(ip) ? ip : 'local';
}

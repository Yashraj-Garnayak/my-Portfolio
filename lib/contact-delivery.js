// Contact form delivery: Upstash Redis, Resend email, local file. Server only; imports nothing but node builtins so tests can load it.
// Secrets are read from env here and never logged or returned.
import { appendFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';

export const RATE = { max: 5, windowSeconds: 600 };
const MAX_BYTES = 5 * 1024 * 1024;
const redis = (env) => {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
};

async function pipeline(r, commands) {
  const res = await fetch(`${r.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${r.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
  const out = await res.json();
  const bad = out.find((item) => item.error);
  if (bad) throw new Error(`Upstash: ${bad.error}`);
  return out.map((item) => item.result);
}

// shortcut: fallback limiter lives in one server instance's memory; Upstash makes it global.
const seen = new Map();
function localAllow(key, now = Date.now()) {
  const recent = (seen.get(key) || []).filter((t) => now - t < RATE.windowSeconds * 1000);
  seen.delete(key);
  if (recent.length >= RATE.max) { seen.set(key, recent); return false; }
  recent.push(now);
  seen.set(key, recent);
  if (seen.size > 1000) seen.delete(seen.keys().next().value);
  return true;
}

/** True when this visitor may send another message. */
export async function allowSend(key, env = process.env) {
  const r = redis(env);
  if (r) {
    try {
      const [count] = await pipeline(r, [['INCR', `rl:${key}`], ['EXPIRE', `rl:${key}`, RATE.windowSeconds, 'NX']]);
      return count <= RATE.max;
    } catch (error) {
      console.error('contact form: rate limit store failed, using memory', error.message);
    }
  }
  return localAllow(key);
}

let warned = false;
/** Saves and/or emails a validated message. Returns true when at least one durable sink worked. */
export async function deliver(values, { env = process.env, to, file = path.join(/*turbopackIgnore: true*/ process.cwd(), 'data', 'messages.jsonl') } = {}) {
  const record = { at: new Date().toISOString(), ...values };
  const sinks = [];
  const r = redis(env);
  if (r) sinks.push(['upstash', () => pipeline(r, [['LPUSH', 'contact:messages', JSON.stringify(record)], ['LTRIM', 'contact:messages', 0, 999]])]);
  if (env.RESEND_API_KEY) sinks.push(['resend', async () => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.CONTACT_FROM || 'Portfolio <onboarding@resend.dev>',
        to: [env.CONTACT_TO || to],
        reply_to: values.email,
        subject: `Portfolio message from ${values.name}`,
        text: `From: ${values.name} <${values.email}>\n\n${values.message}\n`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
  }]);
  if (!env.VERCEL && env.NODE_ENV !== 'production') sinks.push(['file', async () => {
    const line = `${JSON.stringify(record)}\n`;
    await mkdir(path.dirname(file), { recursive: true });
    const size = await stat(/*turbopackIgnore: true*/ file).then((info) => info.size, (error) => { if (error.code === 'ENOENT') return 0; throw error; });
    if (size + Buffer.byteLength(line) > MAX_BYTES) throw new Error('messages file is full');
    await appendFile(/*turbopackIgnore: true*/ file, line, { mode: 0o600 });
  }]);
  if (!sinks.length) {
    if (!warned) { warned = true; console.error('contact form: no storage configured (set UPSTASH_REDIS_REST_URL/TOKEN or RESEND_API_KEY)'); }
    return false;
  }
  const results = await Promise.allSettled(sinks.map(([, run]) => run()));
  results.forEach((result, i) => { if (result.status === 'rejected') console.error(`contact form: ${sinks[i][0]} failed`, result.reason?.message); });
  return results.some((result) => result.status === 'fulfilled');
}

'use server';
// Messages are appended to data/messages.jsonl and no route reads it back.
// File storage needs a persistent disk: it does not work on serverless or other throwaway file systems.
import { appendFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { createLimiter, validateMessage } from '@/lib/messages';

const FILE = path.join(process.cwd(), 'data', 'messages.jsonl');
const MAX_BYTES = 5 * 1024 * 1024;
const allow = createLimiter(5, 10 * 60 * 1000);

const SENT = { ok: true, message: 'Thank you. Your message has been sent.' };
const UNAVAILABLE = 'Your message could not be saved. Please send an email instead.';

export async function sendMessage(previous, formData) {
  // honeypot: people never see this field, so a value means a bot; it gets the same answer as a person
  if (formData?.get('hp_field')) return SENT;
  const { values, errors, ok } = validateMessage((key) => formData?.get(key));
  // sent back so the visitor does not lose what they typed (cut so an oversized post is not echoed whole)
  const typed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.slice(0, 2000)]));
  if (!ok) return { ok: false, message: 'Please correct the marked fields.', errors, values: typed };
  if (!allow()) return { ok: false, message: 'Too many messages just now. Please try again later or send an email.', values: typed };
  try {
    const line = `${JSON.stringify({ at: new Date().toISOString(), ...values })}\n`;
    await mkdir(path.dirname(FILE), { recursive: true });
    const size = await stat(FILE).then((info) => info.size, (error) => {
      if (error.code === 'ENOENT') return 0;
      throw error;
    });
    if (size + Buffer.byteLength(line) > MAX_BYTES) {
      console.error('contact form: data/messages.jsonl is full');
      return { ok: false, message: UNAVAILABLE, values: typed };
    }
    await appendFile(FILE, line, { mode: 0o600 });
  } catch (error) {
    console.error('contact form: could not save a message', error);
    return { ok: false, message: UNAVAILABLE, values: typed };
  }
  return SENT;
}

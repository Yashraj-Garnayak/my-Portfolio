'use server';
import { headers } from 'next/headers';
import site from '@/content/site.json';
import { allowSend, deliver } from '@/lib/contact-delivery';
import { clientKey, validateMessage } from '@/lib/messages';

const SENT = { ok: true, message: 'Thank you. Your message has been sent.' };
const UNAVAILABLE = `Your message could not be saved. Please email ${site.email} instead.`;

export async function sendMessage(previous, formData) {
  // honeypot: people never see this field, so a value means a bot; it gets the same answer as a person
  if (formData?.get('hp_field')) return SENT;
  const { values, errors, ok } = validateMessage((key) => formData?.get(key));
  // sent back so the visitor does not lose what they typed (cut so an oversized post is not echoed whole)
  const typed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.slice(0, 2000)]));
  if (!ok) return { ok: false, message: 'Please correct the marked fields.', errors, values: typed };
  const h = await headers();
  if (!(await allowSend(clientKey((name) => h.get(name))))) return { ok: false, message: 'Too many messages just now. Please try again later or send an email.', values: typed };
  const saved = await deliver(values, { to: site.email }).catch((error) => {
    console.error('contact form: delivery crashed', error.message);
    return false;
  });
  return saved ? SENT : { ok: false, message: UNAVAILABLE, values: typed };
}

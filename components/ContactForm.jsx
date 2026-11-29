'use client';
import { useActionState } from 'react';
import { sendMessage } from '@/app/actions';
import { LIMITS } from '@/lib/messages';

const FIELDS = [
  { name: 'name', label: 'Name', type: 'text', autoComplete: 'name' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'message', label: 'Message' },
];

export default function ContactForm() {
  const [state, action, pending] = useActionState(sendMessage, null);
  return (
    <form className="contact-form" action={action}>
      {FIELDS.map(({ name, label, ...input }) => {
        const error = state?.errors?.[name];
        const Field = name === 'message' ? 'textarea' : 'input';
        return (
          <div key={name} className="field">
            <label htmlFor={`contact-${name}`}>{label}</label>
            <Field id={`contact-${name}`} name={name} required maxLength={LIMITS[name]} defaultValue={state?.values?.[name] ?? ''}
              aria-invalid={error ? true : undefined} aria-describedby={error ? `contact-${name}-error` : undefined}
              {...(name === 'message' ? { rows: 5 } : input)} />
            {error && <p id={`contact-${name}-error`} className="field-error">{error}</p>}
          </div>
        );
      })}
      <div className="hp" aria-hidden="true">
        <label htmlFor="contact-hp">Leave this empty</label>
        <input id="contact-hp" name="hp_field" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" className="send" disabled={pending}>{pending ? 'Sending…' : 'Send message'}</button>
      <p className={`form-status${state && !state.ok ? ' failed' : ''}`} role="status" aria-live="polite">{pending ? '' : state?.message}</p>
    </form>
  );
}

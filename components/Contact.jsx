// A server component, so React never re-renders the .reveal wrapper that the scroll script adds "in" to.
import ContactForm from '@/components/ContactForm';
import { linkIcons } from '@/lib/link-icons';

export default function Contact({ site }) {
  return (
    <section id="contact" className="panel" aria-labelledby="contact-h">
      <div className="reveal">
        <div className="contact-text">
          <p className="eyebrow">Contact</p>
          <h2 id="contact-h">Let’s make something <em>worth hearing about.</em></h2>
          <a className="pill big" href={`mailto:${site.email}`}>{site.email} <span className="arrow" aria-hidden="true">↗</span></a>
          <ul className="links">
            {site.links.map((link) => {
              const icon = linkIcons[link.label];
              return (
                <li key={link.url}>
                  {icon ? (
                    <a className="icon-link" href={link.url}>
                      <svg viewBox={icon.viewBox} aria-hidden="true" focusable="false" fill="currentColor"><path d={icon.d} /></svg>
                      <span className="sr-only">{link.label}</span>
                    </a>
                  ) : <a href={link.url}>{link.label}</a>}
                </li>
              );
            })}
          </ul>
        </div>
        <ContactForm />
      </div>
    </section>
  );
}

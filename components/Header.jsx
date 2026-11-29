export default function Header({ site }) {
  return (
    <header>
      <a className="brand" href="#hero"><span className="mark" aria-hidden="true">+</span><span>{site.shortName}<small>{site.role}</small></span></a>
      <nav aria-label="Main">
        {['Work', 'Journey', 'About', 'Topics', 'Contact'].map((name) => <a key={name} href={`#${name.toLowerCase()}`}>{name}</a>)}
      </nav>
      <a className="pill touch" href="#contact">Get in touch <span className="arrow" aria-hidden="true">›</span></a>
    </header>
  );
}

import HeroParticles from './HeroParticles.jsx';

export default function Hero({ site }) {
  const shown = Object.entries(site.availability ?? {}).filter(([, v]) => v && v.confirmed && v.text).map(([key, v]) => [key, v.text]);
  return (
    <section id="hero" aria-label="Introduction">
      {/* scroll-snap point inside the "Open to Werkstudent roles" block (p about .94); see hero.css */}
      <span className="snap-s3" aria-hidden="true" />
      <div className="stage">
        {/* first in the stage, so the picture is painted over it */}
        <h1 className="name">{site.name.split(' ').map((word) => <span key={word}>{word} </span>)}</h1>
        {/* the still for no JavaScript and reduced motion; lazy, so it is not fetched while hidden */}
        <picture>
          <source media="(orientation: portrait)" srcSet="/frames/m/0001.webp" />
          <img className="still" src="/frames/d/0001.webp" alt="" loading="lazy" />
        </picture>
        <canvas id="c" aria-hidden="true" />
        {/* the non-breaking space makes the role wrap as "Cloud &" / "DevOps" / "Engineer" */}
        <p className="role">{site.role.replace(' &', ' &')}</p>
        <p className="cue" aria-hidden="true">Scroll<span /></p>
        <HeroParticles />
      </div>
      {/* shown one at a time over the rope part of the scroll; stacked below the picture without JavaScript */}
      <div className="beats">
        <article className="block" id="s2">
          <div className="copy">
            <p className="chip">Latest project</p>
            <h2>About 57 million CDN requests, <em>replayed.</em></h2>
            <p>LRU, LFU, Predictive and Hybrid cache policies on real Meta CDN traces. The hybrid ML policy raised hit rate by 0.2 to 0.4 points.</p>
          </div>
        </article>
        <article className="block" id="s3">
          <div className="copy">
            <p className="chip">Right now</p>
            <h2>Open to Werkstudent roles in <em>Cloud &amp; DevOps.</em></h2>
            <p>Based in Frankfurt am Main. Writing beginner-friendly DevOps guides on Hashnode.</p>
            {/* owner-confirmed facts only (content/site.json "availability"); empty or unconfirmed lines are not rendered */}
            {shown.length > 0 && <ul className="avail">{shown.map(([key, text]) => <li key={key}>{text}</li>)}</ul>}
            <a className="pill cta" href="#contact">Get in touch <span className="arrow" aria-hidden="true">↗</span></a>
          </div>
        </article>
        <aside className="index" aria-hidden="true">
          <p>Based in<b>Frankfurt am Main</b></p>
          <p>Focus<b>Cloud &amp; DevOps</b></p>
          <p>Status<b>Open to Werkstudent roles</b></p>
        </aside>
      </div>
    </section>
  );
}

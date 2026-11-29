import AboutScene from './AboutScene';

// .statement > .hold and p.lit are what lib/hero-engine.js uses to light the words.
export default function About({ site }) {
  return (
    <section id="about" aria-labelledby="about-h">
      <div className="statement">
        <div className="hold">
          <img className="about-photo" src="/profile-photo.jpg" width="1000" height="1000" loading="lazy"
            alt={`Portrait of ${site.name} in a dark suit and tie against a grey background`} />
          <div className="about-copy">
            <h2 id="about-h" className="eyebrow">About</h2>
            <p className="lit">{site.about.text} <em>{site.about.highlight}</em></p>
          </div>
          <AboutScene labels={site.about.globe ?? []} />
        </div>
      </div>
    </section>
  );
}

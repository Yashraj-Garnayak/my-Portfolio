import { getMedia } from '@/lib/media';

// An added photo or video replaces the CSS frame in the card's picture box.
function Thumb({ media }) {
  const image = media.find((item) => item.type === 'image');
  if (image) return <div className="thumb" style={{ backgroundImage: `url("${image.url}")` }} />;
  const video = media.find((item) => item.type === 'video');
  // no autoPlay: lib/hero-engine.js plays it unless the visitor asked for reduced motion
  return <div className="thumb">{video && <video src={video.url} muted loop playsInline preload="metadata" aria-hidden="true" />}</div>;
}

export default async function Work({ site, projects }) {
  const media = await Promise.all(projects.map((project) => getMedia(project.slug)));
  const github = site.links.find((link) => link.label === 'GitHub');
  return (
    <section id="work" aria-labelledby="work-h">
      <div className="pin">
        <div className="glass" aria-hidden="true" />
        <div className="head reveal">
          <p className="eyebrow">Work</p>
          <h2 id="work-h">Selected <em>work.</em></h2>
        </div>
        <div className="rail">
          <ul className="cards">
            {projects.map(({ slug, title, github: repo, card, card_explain: explain }, i) => (
              <li key={slug} tabIndex={0}>
                <Thumb media={media[i]} /><h3>{title}</h3>
                <p className="meta">{card.meta}{card.chip && <> <span className="chip">{card.chip}</span></>}</p>
                <p>{card.summary}</p>
                <p className="actions">
                  {/* a plain link: each route has its own global CSS */}
                  <a className="open" href={`/projects/${slug}`} aria-label={`View the ${title} page`}>View project →</a>
                  {repo && <a href={repo} aria-label={`${title} on GitHub`}>GitHub ↗</a>}
                </p>
                <div className="code">
                  <p className="file"><i /><i /><i />{card.file}</p>
                  <div className="scroll" tabIndex={0} role="group" aria-label="Code and explanation">
                    {/* codeHtml is our own markup from content/projects.json */}
                    <pre><code dangerouslySetInnerHTML={{ __html: card.codeHtml }} /></pre>
                    <div className="explain"><p>What this means</p><ul>{explain.map((line) => <li key={line}>{line}</li>)}</ul></div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="earlier">{site.earlier} {github && <a href={github.url}>See my GitHub profile</a>}</p>
      </div>
    </section>
  );
}

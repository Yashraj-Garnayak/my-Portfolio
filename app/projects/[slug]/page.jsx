// Same markup as the page() template in legacy-static/build_projects.py.
import { notFound } from 'next/navigation';
import Badges from '@/components/Badges';
import Walkthrough from '@/components/Walkthrough';
import { getProjects, getSite } from '@/lib/content';
import { getMedia } from '@/lib/media';
import './project.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const [site, projects] = await Promise.all([getSite(), getProjects()]);
  const project = projects.find((p) => p.slug === slug);
  if (!project) notFound();
  return { title: `${project.title} · ${site.shortName}`, description: project.tagline };
}

/** The file hierarchy as nested lists; folders open and close with <details>. */
function Tree({ nodes, depth = 0 }) {
  return (
    <ul>
      {nodes.map((node) => {
        const bare = node.name.replace(/\/+$/, '');
        const note = node.note ? <> <span className="note">{node.note}</span></> : null;
        if (node.children?.length) {
          return (
            <li key={node.name}>
              <details open={depth === 0}>
                <summary><span className="dir">{`${bare}/`}</span>{note}</summary>
                <Tree nodes={node.children} depth={depth + 1} />
              </details>
            </li>
          );
        }
        const folder = node.name.endsWith('/') || node.children != null;
        return <li key={node.name}><span className={folder ? 'dir' : 'file'}>{folder ? `${bare}/` : bare}</span>{note}</li>;
      })}
    </ul>
  );
}

const altText = (name) => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();

export default async function ProjectPage({ params }) {
  const { slug } = await params;
  const [site, projects] = await Promise.all([getSite(), getProjects()]);
  const index = projects.findIndex((p) => p.slug === slug);
  if (index < 0) notFound();
  const project = projects[index];
  const previous = projects[(index - 1 + projects.length) % projects.length];
  const following = projects[(index + 1) % projects.length];
  const media = await getMedia(slug);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header>
        <a className="brand" href="/"><span className="mark" aria-hidden="true">+</span><span>{site.shortName}<small>{site.role}</small></span></a>
        <nav aria-label="Main"><a href="/#work">All projects</a><a href="/#contact">Contact</a></nav>
      </header>
      <main id="main">
        <section className="intro" aria-labelledby="title">
          <p className="eyebrow">{project.kind} · {project.date}</p>
          <h1 id="title">{project.title}</h1>
          <p className="tagline">{project.tagline}</p>
          <h2 className="sr">Skills used</h2>
          <Badges badges={project.badges} />
          <p className="actions">
            <a className="pill" href="#visual">Watch the walkthrough <span aria-hidden="true">↓</span></a>
            {project.github && <a className="pill ghost" href={project.github}>View on GitHub <span aria-hidden="true">↗</span></a>}
          </p>
        </section>

        <section id="visual" aria-labelledby="visual-h">
          <p className="eyebrow">Video walkthrough</p>
          <h2 id="visual-h">{project.visual.title}</h2>
          <p className="lead">An animated diagram of the steps. It is drawn on the page, not a screen recording.</p>
          <Walkthrough key={slug} steps={project.visual.steps} />
        </section>

        <section aria-labelledby="about-h">
          <p className="eyebrow">Overview</p>
          <h2 id="about-h">What it <em>is.</em></h2>
          <div className="prose">{project.overview.map((text) => <p key={text}>{text}</p>)}</div>
        </section>

        <section aria-labelledby="how-h">
          <p className="eyebrow">Inside</p>
          <h2 id="how-h">How it <em>works.</em></h2>
          <ol className="how">
            {project.how.map((h) => <li key={h.heading} className="glass"><h3>{h.heading}</h3><p>{h.text}</p></li>)}
          </ol>
        </section>

        {project.files && (
          <section aria-labelledby="files-h">
            <p className="eyebrow">Files</p>
            <h2 id="files-h">File <em>hierarchy.</em></h2>
            <p className="lead">{project.files.note}</p>
            <div className="explorer glass">
              <p className="bar"><i /><i /><i />{`${project.slug}/`}</p>
              <div className="tree" tabIndex={0} role="group" aria-label="File list"><Tree nodes={project.files.tree} /></div>
            </div>
          </section>
        )}

        {media.length > 0 && (
          <section aria-labelledby="media-h">
            <p className="eyebrow">Gallery</p>
            <h2 id="media-h">Photos and <em>videos</em></h2>
            {project.mediaNote && <p className="lead">{project.mediaNote}</p>}
            <ul className="gallery">
              {media.map((item) => (
                <li key={item.name} className="glass">
                  {item.type === 'video'
                    ? <video src={item.url} controls playsInline preload="metadata" aria-label={altText(item.name)} />
                    : <a href={item.url}><img src={item.url} alt={altText(item.name)} loading="lazy" /></a>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <nav className="pager" aria-label="More projects">
          <a className="glass" href={`/projects/${previous.slug}`}><small>Previous project</small>{previous.title}</a>
          <a className="glass" href={`/projects/${following.slug}`}><small>Next project</small>{following.title}</a>
        </nav>
      </main>
    </>
  );
}

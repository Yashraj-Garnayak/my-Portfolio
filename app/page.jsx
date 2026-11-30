import Hero from '@/components/Hero';
import Work from '@/components/Work';
import Journey from '@/components/Journey';
import About from '@/components/About';
import Skills from '@/components/Skills';
import Writing from '@/components/Writing';
import Contact from '@/components/Contact';
import Header from '@/components/Header';
import ScrollEngine from '@/components/ScrollEngine';
import Scene3D from '@/components/Scene3D';
import { getProjects, getSite } from '@/lib/content';
import './globals.css';
import './hero.css';
import './journey.css';
import './contact.css';
import './about.css';
import './skills.css';
import './work.css';
import './scene.css';

// Static: content/*.json and media/ are read at build time, so edits there need a rebuild (shortcut: no revalidate timer).
export default async function Home() {
  const [site, projects] = await Promise.all([getSite(), getProjects()]);
  return (
    <>
      <a className="skip" href="#work">Skip the intro</a>
      <div className="progress" aria-hidden="true" />
      <Header site={site} />
      <main>
        <Hero site={site} />
        <Work site={site} projects={projects} />
        {/* About rises over Journey (app/about.css) */}
        <div className="cover-pair">
          <Journey journey={site.journey} />
          <About site={site} />
        </div>
        <Skills site={site} />
        <Writing site={site} />
        <Contact site={site} />
      </main>
      <ScrollEngine />
      <Scene3D />
    </>
  );
}

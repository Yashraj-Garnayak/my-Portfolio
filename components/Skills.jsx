// The Topics panel: the skills keyboard in the middle of the request-flow diagram.
import ArchDiagram from './ArchDiagram';
import SkillKeyboard from './SkillKeyboard';

export default function Skills({ site }) {
  return (
    <div id="topics" className="panel topics">
      <div className="head reveal"><p className="eyebrow">Topics</p><h2>Skills I <em>bring.</em></h2></div>
      <ArchDiagram><SkillKeyboard skills={site.skills} /></ArchDiagram>
    </div>
  );
}

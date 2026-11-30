// The skills used on a project page, as colourful CSS keycaps (server component: no JS, no canvas).
import table from '@/lib/skill-icons.json';
import BadgeLean from './BadgeLean';
import { badgeKey, capColours } from '@/lib/keyboard-layout';

export default function Badges({ badges }) {
  return (
    <BadgeLean>
      {badges.map((b) => {
        const { icon, hex, text } = badgeKey(b, table.skills);
        const { cap, ink } = capColours(hex, 'brand');
        return (
          <li key={b.name}>
            <span className="key" aria-hidden="true" style={{ '--cap': cap, '--ink': ink }}>
              {icon ? <svg viewBox={`0 0 ${icon.vb} ${icon.vb}`}><path d={icon.d} /></svg> : <b>{text}</b>}
            </span>
            <span>{b.name}</span>
          </li>
        );
      })}
    </BadgeLean>
  );
}

'use client';
import { useEffect, useRef } from 'react';
import { createArchDiagram } from '@/lib/arch-diagram';
import '@/app/arch.css';

const VPCS = [['a', 'cloud & security'], ['b', 'build & code']];

// small isometric wireframe box
const Cube = () => (
  <svg className="arch-cube" viewBox="0 0 16 18" aria-hidden="true">
    <path d="M8 1 15 5v8l-7 4-7-4V5Z M1 5l7 4 7-4 M8 9v8" />
  </svg>
);

const Node = ({ id, label, cube }) => (
  <div className="arch-node" data-node={id}>{cube && <Cube />}<span>{label}</span></div>
);

const Visitor = ({ side, via }) => (
  <button type="button" className={`arch-node arch-user arch-${side}`} data-node={`user-${side}`} aria-label={`Visitor · ${via}: send a request`}>
    <Cube />
    <span>Visitor · {via}</span>
    <small aria-hidden="true">tap to send</small>
  </button>
);

/** Illustration of a request path. `children` (the skill keyboard) is the middle visitor. */
export default function ArchDiagram({ children }) {
  const stage = useRef(null);
  useEffect(() => createArchDiagram(stage.current), []);
  return (
    <div className="arch">
      <div className="arch-stage" ref={stage}>
        <svg className="arch-wires" aria-hidden="true" focusable="false" />
        <div className="arch-users">
          <Visitor side="left" via="web" />
          <div className="arch-me" data-node="user-key">{children}</div>
          <Visitor side="right" via="mobile" />
        </div>
        <div className="arch-entry"><Node id="gateway" label="API gateway" cube /></div>
        <div className="arch-vpcs">
          {VPCS.map(([g, name]) => (
            <section key={g} className="arch-vpc" aria-label={`VPC ${g.toUpperCase()}, ${name.replace('&', 'and')}`}>
              <Node id={`lb-${g}`} label="Load balancer" cube />
              <div className="arch-asg" data-node={`asg-${g}`}>
                <p>Auto Scaling group</p>
                {[1, 2, 3].map((n) => <Node key={n} id={`inst-${g}${n}`} label={`Instance ${n}`} cube />)}
              </div>
              <div className="arch-stores">
                <Node id={`cache-${g}`} label="Cache" />
                <Node id={`db-${g}`} label="Database" />
                <Node id={`obj-${g}`} label="Object storage" />
              </div>
              <p className="arch-name">VPC {g.toUpperCase()} · {name}</p>
            </section>
          ))}
        </div>
        <p className="arch-log sr-only" aria-live="polite" />
      </div>
      <p className="arch-caption">
        Illustrative request flow. Press a skill to send it through. The two VPCs only sort the skill list; this is not infrastructure I run.
      </p>
    </div>
  );
}

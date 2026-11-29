export default function Journey({ journey }) {
  return (
    <section id="journey" className="panel" aria-labelledby="journey-h">
      <div className="head reveal">
        <p className="eyebrow">Journey</p>
        <h2 id="journey-h">How I <em>got here.</em></h2>
      </div>
      <ol className="timeline">
        {journey.map((step) => (
          <li key={step.heading}>
            {/* focusable so keyboard and touch get the same highlight as hover */}
            <div className="journey-card" tabIndex={0}>
              <p className="journey-when">{step.when}</p>
              <h3>{step.heading}</h3>
              <p className="journey-place">{step.place}</p>
              <p className="journey-text">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      {/* lib/scene.js draws the server rack over this box */}
      <div className="rack-slot" aria-hidden="true" />
    </section>
  );
}

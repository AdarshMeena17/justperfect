import { useRef, useState } from 'react';
import { gsap, useGSAP, prefersReduced } from '../lib/gsap';
import MediaCard from './MediaCard';

const SIZE = { portrait: 'tall', landscape: 'wide', square: 'sq' };

export default function VideoMarquee({ marqueeItems, blocked, onOpen }) {
  const [paused, setPaused] = useState(false);
  const heading = useRef(null);
  // The reel mounts after the catalog arrives, after App's initial reveal pass.
  useGSAP(() => {
    if (!heading.current || prefersReduced()) return;
    gsap.from(heading.current, {
      opacity: 0, y: 40, duration: 0.9, ease: 'power3.out',
      scrollTrigger: { trigger: heading.current, start: 'top 90%', once: true },
    });
  }, { dependencies: [marqueeItems.length], revertOnUpdate: true });

  if (!marqueeItems.length) return null;
  // The set is rendered twice; translating the track by -50% loops seamlessly.
  const half = (ghost) => (
    <ul className="mq__half" aria-hidden={ghost ? "true" : undefined} inert={ghost ? "" : undefined}>
      {marqueeItems.map((item, i) => (
        <li key={item.id} className={`mq__item mq__item--${SIZE[item.orientation]}`}>
          <MediaCard item={item} index={i} caption blocked={blocked || paused} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );

  return (
    <section className="reel" aria-labelledby="reel-h">
      <header className="sec-head sec-head--row" ref={heading}>
        <div>
          <p className="eyebrow mono">(04) Reel</p>
          <h2 id="reel-h" className="sec-title">In motion</h2>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          {paused ? 'Play marquee' : 'Pause marquee'}
        </button>
      </header>
      <div className="mq" data-paused={paused || blocked}>
        <div className="mq__track">
          {half(false)}
          {half(true)}
        </div>
      </div>
    </section>
  );
}

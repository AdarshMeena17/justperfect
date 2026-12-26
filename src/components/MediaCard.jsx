import { useEffect, useRef, useState } from 'react';
import { prefersReduced } from '../lib/gsap';

/** Generated artwork used whenever a poster image is missing. */
export function Poster({ item, index }) {
  const num = String((index ?? 0) + 1).padStart(2, '0');
  return (
    <div className={`poster poster--t${item.tone}`} aria-hidden="true">
      <span className="poster__bar" />
      <span className="poster__num">{num}</span>
      <span className="poster__tag">J/P · PLACEHOLDER</span>
    </div>
  );
}

/**
 * One card, three states: generated placeholder → poster image → video.
 * Visible cards preview automatically unless motion or data saving is enabled.
 */
export default function MediaCard({ item, index, onOpen, caption = false, blocked, className = '' }) {
  const videoRef = useRef(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [playing, setPlaying] = useState(false);

  const hasVideo = Boolean(item.src) && !videoFailed;
  const hasPoster = Boolean(item.poster) && !posterFailed;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || blocked || !hasVideo || prefersReduced() || navigator.connection?.saveData) return;
    let visible = false;
    const update = () => {
      if (!visible || document.hidden) { video.pause(); return; }
      if (!video.getAttribute('src')) video.src = item.src;
      video.play().catch(() => {});
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }, { threshold: 0.2, rootMargin: '120px' });
    observer.observe(video);
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      observer.disconnect();
      video.pause();
      setPlaying(false);
    };
  }, [hasVideo, blocked, item.src]);

  return (
    <button
      type="button"
      className={`mc mc--${item.orientation} ${className}`}
      onClick={event => onOpen?.(item, event.currentTarget)}
      aria-label={`Open ${item.title}, ${item.category}`}
    >
      {hasPoster ? (
        <img className="mc__img" src={item.poster} alt="" loading="lazy" decoding="async" onError={() => setPosterFailed(true)} />
      ) : (
        <Poster item={item} index={index} />
      )}
      {hasVideo && (
        <video
          ref={videoRef}
          className={`mc__vid ${playing ? 'is-on' : ''}`}
          muted
          loop
          playsInline
          preload="none"
          onPlaying={() => setPlaying(true)}
          onError={() => setVideoFailed(true)}
          aria-hidden="true"
          tabIndex={-1}
        />
      )}
      {caption && (
        <span className="mc__cap">
          <span className="mono">{item.category}</span>
          <span className="mc__title">{item.title}</span>
        </span>
      )}
    </button>
  );
}

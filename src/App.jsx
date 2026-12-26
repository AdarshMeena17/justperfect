import { useCallback, useEffect, useRef, useState } from 'react';
import { gsap, ScrollTrigger, useGSAP, prefersReduced } from './lib/gsap';
import { initScroll } from './lib/scroll';
import SiteHeader from './components/SiteHeader';
import HeroExperience from './components/HeroExperience';
import ManifestoSection from './components/ManifestoSection';
import ServicesSection from './components/ServicesSection';
import DuoSection from './components/DuoSection';
import VideoMarquee from './components/VideoMarquee';
import WorkGallery from './components/WorkGallery';
import BookingSection from './components/BookingSection';
import SiteFooter from './components/SiteFooter';
import { request } from './lib/api';
import { site as defaults } from './config/site';
import ProjectViewer from './components/ProjectViewer';

export default function App() {
  const rootRef = useRef(null);
  const viewerTrigger = useRef(null);
  const [active, setActive] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const profile = catalog?.profile;
  const site = profile ? { ...defaults, ...profile,
    instagram: Object.fromEntries(profile.founders.map(f => [f.id, f.instagram])) } : defaults;
  const items = catalog?.videos || [];
  const reel = (catalog?.featured || []).map(id => items.find(v => v.id === id)).filter(Boolean);

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    request('public', undefined, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setCatalog(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!catalog) return;
    const frame = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
      if (['#work', '#contact'].includes(location.hash) && scrollY === 0)
        document.getElementById(location.hash.slice(1))?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, [catalog]);

  const open = useCallback((item, trigger) => {
    viewerTrigger.current = trigger;
    setActive(item);
  }, []);
  const close = useCallback(() => setActive(null), []);

  useEffect(() => initScroll(), []);

  useEffect(() => {
    document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
  }, []);

  // Generic reveal for [data-reveal] blocks
  useGSAP(
    () => {
      if (prefersReduced()) return;
      gsap.set('[data-reveal]', { opacity: 0, y: 40 });
      ScrollTrigger.batch('[data-reveal]', {
        start: 'top 90%',
        once: true,
        onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 0.9, stagger: 0.08, ease: 'power3.out' }),
      });
    },
    { scope: rootRef }
  );

  return (
    <div ref={rootRef}>
      <a className="skip" href="#work">Skip to work</a>
      <SiteHeader />
      <main>
        <HeroExperience />
        <ManifestoSection />
        <ServicesSection />
        <DuoSection site={site} />
        <VideoMarquee marqueeItems={reel} blocked={!!active} onOpen={open} />
        <WorkGallery categories={catalog?.categories || []} media={items} blocked={!!active} onOpen={open}
          loading={!catalog && !error} error={error} retry={() => setReload(i => i + 1)} />
        <BookingSection site={site} categories={catalog?.categories || []} online={catalog?.online} />
      </main>
      <SiteFooter site={site} />
      <ProjectViewer item={active} onClose={close} trigger={viewerTrigger.current} />
    </div>
  );
}

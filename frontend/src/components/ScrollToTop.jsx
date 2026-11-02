import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * ScrollToTop Component
 * Ensures every route navigation (e.g. Home -> Teaching, Home -> Non-Teaching, etc.)
 * instantly resets the window scroll position to the top (0, 0).
 */
export default function ScrollToTop() {
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    if (!hash) {
      window.scrollTo(0, 0);
    } else {
      const element = document.getElementById(hash.replace('#', ''));
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.scrollTo(0, 0);
      }
    }
  }, [pathname, search, hash]);

  // Floating "back to top" button, shown once the page has been scrolled a little.
  const [show, setShow] = useState(false);
  const [footerVisible, setFooterVisible] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 500);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);

  useEffect(() => {
    const footer = document.querySelector('footer');
    if (!footer || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setFooterVisible(entry.isIntersecting), { threshold: 0.08 });
    observer.observe(footer);
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <>
      <style>{`
        .stt { position: fixed; right: 18px; bottom: 18px; z-index: 60; width: 46px; height: 46px; border-radius: 50%; border: 2px solid #153D30; background: #078052; color: #fff; font-weight: 800; display: grid; place-items: center; cursor: pointer; box-shadow: 0 8px 22px rgba(0,0,0,.3); opacity: 0; transform: translateY(14px); pointer-events: none; transition: opacity .2s, transform .2s, background .15s; padding: 0; }
        .stt.on { opacity: 1; transform: none; pointer-events: auto; }
        .stt.at-footer { opacity: 0; transform: translateY(14px); pointer-events: none; }
        .stt:hover { background: #153D30; }
        @media (max-width: 560px) { .stt { right: 12px; bottom: 12px; width: 42px; height: 42px; } }
      `}</style>
      <button type="button" className={`stt${show ? ' on' : ''}${footerVisible ? ' at-footer' : ''}`} aria-label="Scroll to top" title="Back to top" tabIndex={show && !footerVisible ? 0 : -1}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15" /></svg>
      </button>
    </>
  );
}

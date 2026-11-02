import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMediaUrl } from '../utils/api';

const INTERVAL_MS = 5000;

function AdCarousel({ slides: allSlides, className = '' }) {
  const navigate = useNavigate();
  const trackRef = useRef(null);
  const scrollFrame = useRef(null);
  const [broken, setBroken] = useState(() => new Set());
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const slides = allSlides.filter((slide) => !broken.has(slide.id));
  const count = slides.length;
  const activeIndex = count ? Math.min(index, count - 1) : 0;

  const go = useCallback((requestedIndex) => {
    if (!count) return;
    const nextIndex = ((requestedIndex % count) + count) % count;
    setIndex(nextIndex);
    const track = trackRef.current;
    const card = track?.children[nextIndex];
    if (track && card) track.scrollTo({ left: card.offsetLeft - track.offsetLeft, behavior: 'smooth' });
  }, [count]);

  useEffect(() => {
    if (paused || count < 2) return undefined;
    const timer = setInterval(() => go(activeIndex + 1), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [activeIndex, count, go, paused]);

  useEffect(() => () => {
    if (scrollFrame.current) cancelAnimationFrame(scrollFrame.current);
  }, []);

  const syncIndexToScroll = () => {
    if (scrollFrame.current) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      const track = trackRef.current;
      if (!track?.children.length) return;
      let nearest = 0;
      let distance = Infinity;
      Array.from(track.children).forEach((card, cardIndex) => {
        const nextDistance = Math.abs((card.offsetLeft - track.offsetLeft) - track.scrollLeft);
        if (nextDistance < distance) {
          distance = nextDistance;
          nearest = cardIndex;
        }
      });
      setIndex(nearest);
    });
  };

  if (count === 0) return null;
  const sizeClass = count === 1 ? ' is-single' : count === 2 ? ' is-double' : '';

  return (
    <section
      className={`adc ${className}${sizeClass}`}
      aria-label="Recruitment advertisements"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      <style>{`
        .adc { position: relative; width: 100%; }
        .adc-track { display: flex; gap: 18px; width: 100%; padding: 4px 2px 12px; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; scroll-padding-inline: 2px; scrollbar-width: none; overscroll-behavior-inline: contain; box-sizing: border-box; }
        .adc-track::-webkit-scrollbar { display: none; }
        .adc-card { flex: 0 0 calc((100% - 36px) / 3); min-width: 0; overflow: hidden; scroll-snap-align: start; border: 1px solid #dfe8e3; border-radius: 16px; background: #fff; box-shadow: 0 8px 24px rgba(21,61,48,.09); }
        .adc.is-single .adc-track { justify-content: center; }
        .adc.is-single .adc-card { flex-basis: min(440px, 100%); }
        .adc.is-double .adc-card { flex-basis: calc((100% - 18px) / 2); }
        .adc-poster { display: block; width: 100%; aspect-ratio: 4 / 5; object-fit: contain; background: #f7f9f8; }
        .adc-actions { display: grid; gap: 8px; padding: 12px; border-top: 1px solid #e3ebe7; }
        .adc-details { width: 100%; min-height: 42px; padding: 9px 12px; overflow: hidden; border: 1px solid #078052; border-radius: 10px; background: #078052; color: #fff; font: inherit; font-size: .82rem; font-weight: 800; line-height: 1.25; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; transition: background .18s, transform .18s; }
        .adc-details:hover { background: #056f47; transform: translateY(-1px); }
        .adc-arrow { position: absolute; z-index: 3; top: 43%; width: 40px; height: 40px; display: grid; place-items: center; padding: 0; border: 1px solid #d6e2dc; border-radius: 50%; background: rgba(255,255,255,.96); color: #153D30; box-shadow: 0 5px 16px rgba(21,61,48,.16); cursor: pointer; transform: translateY(-50%); }
        .adc-prev { left: 10px; } .adc-next { right: 10px; }
        .adc-arrow:hover { border-color: #078052; color: #078052; }
        .adc-dots { display: flex; justify-content: center; gap: 8px; min-height: 16px; padding-top: 2px; }
        .adc-dot { width: 8px; height: 8px; padding: 0; border: 0; border-radius: 50%; background: #bdcbc4; cursor: pointer; }
        .adc-dot.on { background: #078052; transform: scale(1.25); }
        @media (max-width: 900px) {
          .adc-card, .adc.is-double .adc-card { flex-basis: calc((100% - 18px) / 2); }
        }
        @media (max-width: 640px) {
          .adc-track { gap: 12px; padding-bottom: 10px; }
          .adc-card, .adc.is-double .adc-card, .adc.is-single .adc-card { flex-basis: 91%; border-radius: 14px; }
          .adc.is-single .adc-track { justify-content: flex-start; }
          .adc-actions { padding: 10px; }
          .adc-details { min-height: 40px; font-size: .78rem; }
          .adc-arrow { width: 30px; height: 44px; top: 42%; border: 0; border-radius: 0; background: transparent; box-shadow: none; color: #153D30; filter: drop-shadow(0 1px 1px rgba(255,255,255,.95)); }
          .adc-arrow:hover { border: 0; background: transparent; color: #078052; }
          .adc-arrow:focus-visible { outline: 2px solid #078052; outline-offset: 2px; }
          .adc-arrow svg { width: 26px; height: 26px; }
          .adc-prev { left: 6px; } .adc-next { right: 6px; }
        }
      `}</style>

      <div ref={trackRef} className="adc-track" onScroll={syncIndexToScroll}>
        {slides.map((slide) => {
          const links = slide.vacancyLinks || [];
          return (
            <article key={slide.id} className="adc-card">
              <img
                className="adc-poster"
                src={getMediaUrl(slide.url)}
                alt={slide.title || 'Recruitment advertisement'}
                loading="lazy"
                onError={() => setBroken((current) => new Set(current).add(slide.id))}
              />
              {links.length > 0 && (
                <div className="adc-actions">
                  {links.map((link) => (
                    <button key={link.id} type="button" className="adc-details" onClick={() => navigate(`/jobs/${link.id}`)} title={link.title}>
                      {links.length === 1 ? 'View vacancy details' : `View ${link.title}`}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {count > 1 && (
        <>
          <button type="button" className="adc-arrow adc-prev" onClick={() => go(activeIndex - 1)} aria-label="Previous advertisement">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <button type="button" className="adc-arrow adc-next" onClick={() => go(activeIndex + 1)} aria-label="Next advertisement">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
          <div className="adc-dots">
            {slides.map((slide, dotIndex) => (
              <button key={slide.id} type="button" className={`adc-dot${dotIndex === activeIndex ? ' on' : ''}`} onClick={() => go(dotIndex)} aria-label={`Go to advertisement ${dotIndex + 1}`} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default AdCarousel;

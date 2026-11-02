import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getMediaUrl } from '../utils/api';

const INTERVAL_MS = 5000;

/**
 * Auto-playing advertisement carousel. Posters stay uncropped and are presented on a clean,
 * neutral stage with standard carousel controls.
 * slides: [{ id, url, title, subtitle }]
 */
function AdCarousel({ slides: allSlides, className = '' }) {
  // A poster whose file is missing would show as a black slide, so slides that fail to load are dropped.
  const [broken, setBroken] = useState(() => new Set());
  const slides = allSlides.filter((s) => !broken.has(s.id));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [zoom, setZoom] = useState(false);
  const touchX = useRef(null);
  const count = slides.length;

  const go = useCallback((i) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  useEffect(() => {
    if (paused || zoom || count < 2) return undefined;
    const t = setInterval(() => setIndex((i) => (i + 1) % count), INTERVAL_MS);
    return () => clearInterval(t);
  }, [paused, zoom, count]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') go(index - 1);
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'Escape') setZoom(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, go]);

  if (count === 0) return null;
  const current = slides[index] || slides[0];

  return (
    <div
      className={`adc ${className}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - (touchX.current ?? 0);
        if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
        touchX.current = null;
        setPaused(false);
      }}
    >
      <style>{`
        .adc { position: relative; width: 100%; height: clamp(440px, calc(100vh - 190px), 820px); border: 1px solid #dfe8e3; border-radius: 18px; overflow: hidden; background: #fff; isolation: isolate; box-shadow: 0 10px 32px rgba(21,61,48,.10); }
        .adc-slide { position: absolute; inset: 0 0 52px; opacity: 0; transition: opacity .45s ease; pointer-events: none; background: #f7f9f8; }
        .adc-slide.on { opacity: 1; pointer-events: auto; }
        .adc-img { width: 100%; height: 100%; object-fit: contain; padding: 12px 56px; box-sizing: border-box; cursor: zoom-in; }
        .adc-arrow { position: absolute; z-index: 3; top: calc(50% - 26px); transform: translateY(-50%); width: 42px; height: 42px; border-radius: 50%; border: 1px solid #d6e2dc; background: rgba(255,255,255,.94); color: #153D30; display: grid; place-items: center; cursor: pointer; box-shadow: 0 5px 16px rgba(21,61,48,.14); transition: border-color .15s, color .15s, transform .15s, box-shadow .15s; }
        .adc-arrow:hover { border-color: #08A064; color: #078052; transform: translateY(-50%) scale(1.05); box-shadow: 0 7px 20px rgba(21,61,48,.20); }
        .adc-prev { left: 12px; } .adc-next { right: 12px; }
        .adc-footer { position: absolute; z-index: 4; inset: auto 0 0; height: 52px; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 14px; padding: 0 18px; border-top: 1px solid #e3ebe7; background: #fff; box-sizing: border-box; }
        .adc-title { min-width: 0; overflow: hidden; color: #153D30; font-size: .84rem; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
        .adc-dots { display: flex; align-items: center; justify-content: center; gap: 8px; }
        .adc-dot { width: 8px; height: 8px; padding: 0; border-radius: 50%; border: 0; background: #bdcbc4; cursor: pointer; transition: background .2s, transform .2s; }
        .adc-dot:hover { background: #6e8d7e; }
        .adc-dot.on { background: #078052; transform: scale(1.3); }
        .adc-count { justify-self: end; color: #64748B; font-size: .78rem; font-weight: 700; }
        .adc-zoom { position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,.92); display: grid; place-items: center; padding: 20px; cursor: zoom-out; }
        .adc-zoom img { max-width: 100%; max-height: 100%; object-fit: contain; }
        @media (max-width: 640px) {
          .adc { height: clamp(430px, calc(100vh - 160px), 650px); border-radius: 14px; }
          .adc-slide { bottom: 48px; }
          .adc-img { padding: 8px; }
          .adc-arrow { top: calc(50% - 24px); width: 36px; height: 36px; }
          .adc-arrow svg { width: 18px; height: 18px; }
          .adc-prev { left: 8px; } .adc-next { right: 8px; }
          .adc-footer { height: 48px; grid-template-columns: minmax(0, 1fr) auto auto; gap: 10px; padding: 0 12px; }
          .adc-title { font-size: .75rem; }
          .adc-count { font-size: .72rem; }
        }
      `}</style>

      {slides.map((s, i) => (
        <div key={s.id} className={`adc-slide${i === index ? ' on' : ''}`} aria-hidden={i !== index}>
          <img className="adc-img" src={getMediaUrl(s.url)} alt={s.title} loading="eager" onClick={() => setZoom(true)} onError={() => setBroken((b) => new Set(b).add(s.id))} />
        </div>
      ))}

      {count > 1 && (
        <>
          <button className="adc-arrow adc-prev" onClick={() => go(index - 1)} aria-label="Previous advertisement">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <button className="adc-arrow adc-next" onClick={() => go(index + 1)} aria-label="Next advertisement">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
        </>
      )}

      <div className="adc-footer">
        <div className="adc-title">{current.subtitle || 'Recruitment advertisement'}</div>
        <div className="adc-dots">
          {count > 1 && slides.map((s, i) => (
            <button key={s.id} className={`adc-dot${i === index ? ' on' : ''}`} onClick={() => go(i)} aria-label={`Go to advertisement ${i + 1}`} />
          ))}
        </div>
        <div className="adc-count">{index + 1} / {count}</div>
      </div>

      {zoom && (
        <div className="adc-zoom" onClick={() => setZoom(false)}>
          <img src={getMediaUrl(current.url)} alt={current.title} />
        </div>
      )}
    </div>
  );
}

export default AdCarousel;

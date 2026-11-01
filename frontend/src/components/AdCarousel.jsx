import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getMediaUrl } from '../utils/api';

const INTERVAL_MS = 5000;

/**
 * Auto-playing advertisement carousel. Each slide shows the WHOLE poster (never cropped) over a
 * blurred, colour-matched copy of itself, so the poster's own palette fills the stage.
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
        .adc { position: relative; width: 100%; height: clamp(340px, calc(100vh - 215px), 760px); border-radius: 22px; overflow: hidden; background: #111; isolation: isolate; box-shadow: 0 18px 50px rgba(15,23,42,.25); }
        .adc-slide { position: absolute; inset: 0; opacity: 0; transition: opacity .7s ease; pointer-events: none; }
        .adc-slide.on { opacity: 1; pointer-events: auto; }
        .adc-bg { position: absolute; inset: -60px; background-size: cover; background-position: center; filter: blur(46px) saturate(1.5) brightness(.85); transform: scale(1.1); }
        .adc-shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.25), rgba(0,0,0,0) 30%, rgba(0,0,0,0) 70%, rgba(0,0,0,.45)); }
        .adc-img { position: relative; z-index: 1; width: 100%; height: 100%; object-fit: contain; padding: 22px 70px 46px; box-sizing: border-box; cursor: zoom-in; filter: drop-shadow(0 10px 30px rgba(0,0,0,.35)); }
        .adc-badge { position: absolute; z-index: 3; top: 16px; left: 16px; background: rgba(0,0,0,.55); color: #fff; font-size: .72rem; font-weight: 800; letter-spacing: .8px; padding: 6px 12px; border-radius: 999px; backdrop-filter: blur(6px); }
        .adc-badge i { display: inline-block; width: 7px; height: 7px; background: #ef4444; border-radius: 50%; margin-right: 7px; }
        .adc-count { position: absolute; z-index: 3; top: 16px; right: 16px; background: rgba(0,0,0,.55); color: #fff; font-size: .75rem; font-weight: 700; padding: 6px 12px; border-radius: 999px; }
        .adc-arrow { position: absolute; z-index: 3; top: 50%; transform: translateY(-50%); width: 48px; height: 48px; border-radius: 50%; border: 0; background: rgba(0,0,0,.6); color: #fff; display: grid; place-items: center; cursor: pointer; transition: background .15s, transform .15s; }
        .adc-arrow:hover { background: rgba(0,0,0,.85); transform: translateY(-50%) scale(1.06); }
        .adc-prev { left: 14px; } .adc-next { right: 14px; }
        .adc-dots { position: absolute; z-index: 3; bottom: 14px; left: 0; right: 0; display: flex; justify-content: center; gap: 8px; }
        .adc-dot { width: 9px; height: 9px; padding: 0; border-radius: 999px; border: 0; background: rgba(255,255,255,.5); cursor: pointer; transition: all .25s; }
        .adc-dot.on { width: 28px; background: #fbbf24; }
        .adc-bar { position: absolute; z-index: 3; left: 0; bottom: 0; height: 3px; background: #fbbf24; animation: adcbar ${INTERVAL_MS}ms linear; }
        @keyframes adcbar { from { width: 0 } to { width: 100% } }
        .adc-zoom { position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,.92); display: grid; place-items: center; padding: 20px; cursor: zoom-out; }
        .adc-zoom img { max-width: 100%; max-height: 100%; object-fit: contain; }
        @media (max-width: 640px) {
          .adc { height: clamp(320px, calc(100vh - 200px), 560px); border-radius: 16px; }
          .adc-img { padding: 16px 12px 40px; }
          .adc-arrow { width: 36px; height: 36px; } .adc-prev { left: 6px; } .adc-next { right: 6px; }
        }
      `}</style>

      {slides.map((s, i) => (
        <div key={s.id} className={`adc-slide${i === index ? ' on' : ''}`} aria-hidden={i !== index}>
          <div className="adc-bg" style={{ backgroundImage: `url("${getMediaUrl(s.url)}")` }} />
          <div className="adc-shade" />
          <img className="adc-img" src={getMediaUrl(s.url)} alt={s.title} loading="eager" onClick={() => setZoom(true)} onError={() => setBroken((b) => new Set(b).add(s.id))} />
        </div>
      ))}

      <div className="adc-badge"><i />{current.subtitle || 'RECRUITMENT'}</div>
      {count > 1 && <div className="adc-count">{index + 1} / {count}</div>}

      {count > 1 && (
        <>
          <button className="adc-arrow adc-prev" onClick={() => go(index - 1)} aria-label="Previous advertisement">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <button className="adc-arrow adc-next" onClick={() => go(index + 1)} aria-label="Next advertisement">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
          <div className="adc-dots">
            {slides.map((s, i) => (
              <button key={s.id} className={`adc-dot${i === index ? ' on' : ''}`} onClick={() => go(i)} aria-label={`Go to advertisement ${i + 1}`} />
            ))}
          </div>
          {!paused && !zoom && <div key={index} className="adc-bar" />}
        </>
      )}

      {zoom && (
        <div className="adc-zoom" onClick={() => setZoom(false)}>
          <img src={getMediaUrl(current.url)} alt={current.title} />
        </div>
      )}
    </div>
  );
}

export default AdCarousel;

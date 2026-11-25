import { useCallback, useEffect, useRef, useState } from 'react';
import './LaunchCeremony.css';

const SEEN_KEY = 'dypiu_launch_ceremony_seen';
const CONFETTI_COLORS = ['#f5c542', '#e11d48', '#0891b2', '#078052', '#ea580c', '#ffffff', '#3b82f6'];

// Scissors cursor: the pointer sits on the blade tips; the jaws close ~60px behind the tips.
const CURSOR_W = 260;
const CURSOR_H = 117;
const TIP_X = 254.8;
const TIP_Y = 58.5;
const CURSOR_ANGLE = -30;
const TIP_TO_JAWS = [52, -30]; // screen offset from the cut point to the blade tips

// Fixed on purpose: this is the launch day, so the date must not change when the page is opened later.
const LAUNCH_DATE_ISO = '2026-11-25';
const LAUNCH_DATE_TEXT = '25 November 2026';

const PORTAL_NAME = 'Recruitment Portal';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const TAU = Math.PI * 2;

function shouldShow() {
  try {
    if (new URLSearchParams(window.location.search).has('ribbon')) return true;
    return !sessionStorage.getItem(SEEN_KEY);
  } catch {
    return true;
  }
}

function markSeen() {
  try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* storage unavailable */ }
}

/** Pre-rendered satin rosette (14 gold-edged petals, centre boss and two tails). */
function makeRosetteSprite() {
  const c = document.createElement('canvas');
  c.width = 140;
  c.height = 170;
  const g = c.getContext('2d');
  g.translate(70, 70);
  g.fillStyle = '#9f1239';
  g.beginPath(); g.moveTo(-16, 24); g.lineTo(-34, 92); g.lineTo(-10, 76); g.lineTo(2, 98); g.lineTo(10, 30); g.closePath(); g.fill();
  g.fillStyle = '#be123c';
  g.beginPath(); g.moveTo(16, 24); g.lineTo(34, 92); g.lineTo(10, 76); g.lineTo(-2, 98); g.lineTo(-10, 30); g.closePath(); g.fill();
  g.lineWidth = 1.8;
  g.strokeStyle = '#fbbf24';
  for (let i = 0; i < 14; i += 1) {
    g.save();
    g.rotate((i * TAU) / 14);
    g.beginPath();
    g.ellipse(0, -30, 13, 32, 0, 0, TAU);
    g.fillStyle = i % 2 ? '#e11d48' : '#f43f5e';
    g.fill();
    g.stroke();
    g.restore();
  }
  const rg = g.createRadialGradient(-6, -7, 2, 0, 0, 22);
  rg.addColorStop(0, '#fff3c4');
  rg.addColorStop(1, '#b7791f');
  g.beginPath(); g.arc(0, 0, 21, 0, TAU); g.fillStyle = rg; g.fill();
  g.strokeStyle = '#fff7d6'; g.lineWidth = 2; g.stroke();
  return c;
}

/**
 * The ribbon: a flat satin band drawn on a canvas, tied between two gold posts.
 * Before the cut it sags, ripples like cloth and twists so its bright front and dark back faces alternate.
 * On the cut it becomes two particle chains (verlet physics: gravity, rigid links, air drag, flutter), so each
 * piece drops, whips, swings and settles hanging from its post exactly like cloth.
 */
function RibbonCanvas({ apiRef, wrapRef }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const sprite = makeRosetteSprite();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0; let H = 0; let aY = 0; let sag = 0; let Wd = 44; let dpr = 1;
    let sim = null; // { t0, chains }
    let raf = 0; let last = 0; let acc = 0;
    const STEP = 1 / 120;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r = wrapRef.current.getBoundingClientRect();
      aY = r.top + r.height * 0.26;
      sag = r.height * 0.36;
      Wd = clamp(r.height * 0.27, 46, 80);
    };

    const xA = () => W * 0.07;
    const xB = () => W * 0.93;
    const lam = () => Math.max(W * 0.5, 480);
    const mu = () => Math.max(W * 0.5, 520);
    const idleAmp = () => (reduce ? 0 : Math.max(5, Wd * 0.2));
    const baseY = (x) => { const u = (x - xA()) / (xB() - xA()); return aY + sag * 4 * u * (1 - u); };
    const wave = (x, t) => Math.sin((TAU * x) / lam() - 1.7 * t);
    const centerY = (x, t, amp) => baseY(x) + amp * wave(x, t);
    const phaseAt = (ox, t, extra) => (TAU * ox) / mu() + 0.95 * t + extra;

    /** One cross-section of the band: centre (x,y), unit normal (nx,ny), twist phase ph. */
    const band = (x, y, nx, ny, ph, ang) => {
      const c = Math.cos(ph);
      const half = (Wd / 2) * Math.max(0.17, Math.abs(c));
      const tilt = Math.sin(ph) * Wd * 0.1;
      return {
        tx: x - nx * half, ty: y - ny * half + tilt,
        bx: x + nx * half, by: y + ny * half + tilt,
        mx: x, my: y + tilt, c, ang,
      };
    };

    const ptPre = (x, t, amp) => {
      const y = centerY(x, t, amp);
      const slope = (centerY(x + 1, t, amp) - centerY(x - 1, t, amp)) / 2;
      const len = Math.hypot(slope, 1);
      return band(x, y, -slope / len, 1 / len, phaseAt(x, t, 0), Math.atan2(slope, 1));
    };

    const stripPre = (t, amp) => {
      const a = xA(); const b = xB();
      const n = Math.ceil((b - a) / 6) + 1;
      const pts = [];
      for (let i = 0; i < n; i += 1) pts.push(ptPre(a + ((b - a) * i) / (n - 1), t, amp));
      return pts;
    };

    const stripChain = (ch, t, visAmp, extra) => {
      const pts = [];
      for (let i = 0; i < ch.n; i += 1) {
        const i0 = Math.max(0, i - 1); const i1 = Math.min(ch.n - 1, i + 1);
        const dx = ch.x[i1] - ch.x[i0]; const dy = ch.y[i1] - ch.y[i0];
        const len = Math.hypot(dx, dy) || 1;
        const ww = visAmp ? visAmp * wave(ch.ox[i], t) : 0;
        pts.push(band(ch.x[i], ch.y[i] + ww, -dy / len, dx / len, phaseAt(ch.ox[i], t, extra), Math.atan2(dy, dx)));
      }
      return pts;
    };

    const drawStrip = (pts) => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.mx, p.my + Wd * 0.75) : ctx.moveTo(p.mx, p.my + Wd * 0.75)));
      ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = Wd * 0.7; ctx.stroke();

      for (let i = 0; i < pts.length - 1; i += 1) {
        const a = pts[i]; const b = pts[i + 1];
        const c = (a.c + b.c) / 2;
        const k = Math.abs(c);
        const col = c >= 0
          ? `hsl(348 80% ${30 + 24 * Math.sqrt(k)}%)`
          : `hsl(345 72% ${19 + 13 * k}%)`;
        ctx.beginPath();
        ctx.moveTo(a.tx, a.ty); ctx.lineTo(b.tx, b.ty); ctx.lineTo(b.bx, b.by); ctx.lineTo(a.bx, a.by); ctx.closePath();
        ctx.fillStyle = col; ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a.tx, a.ty); ctx.lineTo(b.tx, b.ty);
        ctx.lineTo(b.tx + (b.bx - b.tx) * 0.32, b.ty + (b.by - b.ty) * 0.32);
        ctx.lineTo(a.tx + (a.bx - a.tx) * 0.32, a.ty + (a.by - a.ty) * 0.32);
        ctx.closePath();
        ctx.fillStyle = `rgba(255,255,255,${(c >= 0 ? 0.32 : 0.1) * k})`; ctx.fill();
      }
      ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 2;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.tx, p.ty) : ctx.moveTo(p.tx, p.ty))); ctx.stroke();
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.bx, p.by) : ctx.moveTo(p.bx, p.by))); ctx.stroke();
    };

    const drawRosette = (p) => {
      const s = (Wd * 2.5) / 140;
      ctx.save();
      ctx.translate(p.mx, p.my);
      ctx.rotate(p.ang);
      ctx.scale(s, s);
      ctx.drawImage(sprite, -70, -70);
      ctx.restore();
    };

    /** Gold stanchion posts the ribbon is tied to. */
    const drawPosts = () => {
      [xA(), xB()].forEach((x) => {
        const top = aY - Wd * 1.2;
        const g = ctx.createLinearGradient(x - 9, 0, x + 9, 0);
        g.addColorStop(0, '#7a560f'); g.addColorStop(0.35, '#fde68a'); g.addColorStop(0.7, '#d9a21b'); g.addColorStop(1, '#6b4a0b');
        ctx.fillStyle = g;
        ctx.fillRect(x - 9, top, 18, H - top + 4);
        const rg = ctx.createRadialGradient(x - 5, top - 6, 2, x, top, 18);
        rg.addColorStop(0, '#fff7d6'); rg.addColorStop(0.5, '#f5c542'); rg.addColorStop(1, '#8a6414');
        ctx.beginPath(); ctx.arc(x, top, 17, 0, TAU); ctx.fillStyle = rg; ctx.fill();
      });
    };
    const drawRings = () => {
      [xA(), xB()].forEach((x) => {
        const g = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
        g.addColorStop(0, '#7a560f'); g.addColorStop(0.4, '#fff3c4'); g.addColorStop(1, '#8a6414');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x - 14, aY - Wd * 0.55, 28, Wd * 1.1, 6);
        ctx.fill();
      });
    };

    // ---- cloth physics ----
    const buildChains = (cx, t) => {
      const a = xA(); const b = xB();
      const n = Math.max(48, Math.ceil((b - a) / 8)) + 1;
      const amp = idleAmp();
      const xs = []; const ys = [];
      let ic = 0; let best = Infinity;
      for (let i = 0; i < n; i += 1) {
        const x = a + ((b - a) * i) / (n - 1);
        xs.push(x); ys.push(centerY(x, t, amp));
        if (Math.abs(x - cx) < best) { best = Math.abs(x - cx); ic = i; }
      }
      const mk = (from, to, pinFirst, seed, rx) => {
        const m = to - from + 1;
        const c = {
          n: m, x: new Float64Array(m), y: new Float64Array(m), px: new Float64Array(m), py: new Float64Array(m),
          ox: new Float64Array(m), rest: new Float64Array(m - 1), pinFirst, seed, ri: -1,
        };
        let bd = Infinity;
        for (let i = 0; i < m; i += 1) {
          c.x[i] = xs[from + i]; c.y[i] = ys[from + i]; c.px[i] = c.x[i]; c.py[i] = c.y[i]; c.ox[i] = c.x[i];
          if (Math.abs(c.x[i] - rx) < bd) { bd = Math.abs(c.x[i] - rx); c.ri = i; }
          if (i) c.rest[i - 1] = Math.hypot(c.x[i] - c.x[i - 1], c.y[i] - c.y[i - 1]);
        }
        // the freed end recoils: a flick toward its post and down
        for (let k = 0; k < Math.min(8, m); k += 1) {
          const j = pinFirst ? m - 1 - k : k;
          const f = 1 - k / 8;
          c.px[j] = c.x[j] - (pinFirst ? -1 : 1) * 260 * f * STEP;
          c.py[j] = c.y[j] - 160 * f * STEP;
        }
        return c;
      };
      return {
        chains: [mk(0, ic, true, 0, W * 0.3), mk(ic, n - 1, false, 2.1, W * 0.7)],
        cutX: xs[ic], cutY: ys[ic],
      };
    };

    const gravity = () => clamp(W * 2.8, 2400, 5200);

    const step = (c, t) => {
      const g = gravity();
      const h2 = STEP * STEP;
      const damp = 0.9972;
      for (let i = 0; i < c.n; i += 1) {
        if ((c.pinFirst && i === 0) || (!c.pinFirst && i === c.n - 1)) continue;
        const vx = (c.x[i] - c.px[i]) * damp;
        const vy = (c.y[i] - c.py[i]) * damp;
        c.px[i] = c.x[i]; c.py[i] = c.y[i];
        // gentle turbulence so the cloth flutters instead of hanging like a rope
        const fl = Math.sin(i * 0.23 + t * 7.5 + c.seed) * g * 0.07;
        c.x[i] += vx + fl * h2;
        c.y[i] += vy + g * h2;
      }
      for (let it = 0; it < 26; it += 1) {
        for (let j = 0; j < c.n - 1; j += 1) {
          const dx = c.x[j + 1] - c.x[j]; const dy = c.y[j + 1] - c.y[j];
          const d = Math.hypot(dx, dy) || 1e-6;
          const diff = (d - c.rest[j]) / d;
          const aPinned = c.pinFirst && j === 0;
          const bPinned = !c.pinFirst && j + 1 === c.n - 1;
          const wa = aPinned ? 0 : 1; const wb = bPinned ? 0 : 1;
          const s = wa + wb;
          if (!s) continue;
          c.x[j] += (dx * diff * wa) / s; c.y[j] += (dy * diff * wa) / s;
          c.x[j + 1] -= (dx * diff * wb) / s; c.y[j + 1] -= (dy * diff * wb) / s;
        }
      }
    };

    const frame = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, W, H);
      drawPosts();

      if (!sim) {
        const A = idleAmp();
        drawStrip(stripPre(t, A));
        drawRosette(ptPre(W * 0.3, t, A));
        drawRosette(ptPre(W * 0.7, t, A));
      } else {
        acc += dt;
        while (acc >= STEP) { sim.chains.forEach((c) => step(c, t)); acc -= STEP; }
        const tau = (now - sim.t0) / 1000;
        const visAmp = idleAmp() * Math.max(0, 1 - tau / 0.45);
        const extra = 3 * (1 - Math.exp(-1.5 * tau));
        sim.chains.forEach((c) => {
          const pts = stripChain(c, t, visAmp, extra);
          drawStrip(pts);
          if (c.ri >= 0) drawRosette(pts[c.ri]);
        });
      }
      drawRings();
      raf = requestAnimationFrame(frame);
    };

    resize();
    raf = requestAnimationFrame(frame);
    window.addEventListener('resize', resize);

    const cutX = (clientX) => clamp(clientX, W * 0.34, W * 0.66);
    apiRef.current = {
      pointAt: (clientX) => {
        const x = cutX(clientX);
        return { x, y: centerY(x, performance.now() / 1000, idleAmp()) };
      },
      cut: (clientX) => {
        if (sim) return null;
        const now = performance.now();
        const built = buildChains(cutX(clientX), now / 1000);
        sim = { t0: now, chains: built.chains };
        acc = 0;
        return { x: built.cutX, y: built.cutY };
      },
    };

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      apiRef.current = null;
    };
  }, [apiRef, wrapRef]);

  return <canvas ref={canvasRef} className="lc-canvas" aria-hidden="true" />;
}

function Handle({ flip }) {
  return (
    <g transform={flip ? 'scale(1 -1)' : undefined}>
      <path d="M-26 5 C-52 12 -66 18 -78 24" stroke="url(#lc-enamel)" strokeWidth="17" strokeLinecap="round" fill="none" />
      <ellipse cx="-112" cy="40" rx="46" ry="30" transform="rotate(24 -112 40)" fill="none" stroke="url(#lc-enamel)" strokeWidth="19" />
      <ellipse cx="-112" cy="40" rx="46" ry="30" transform="rotate(24 -112 40)" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="3" strokeDasharray="60 400" strokeDashoffset="-150" />
    </g>
  );
}

function Blade({ flip }) {
  return (
    <g transform={flip ? 'scale(1 -1)' : undefined}>
      <path d="M-30 -8 L196 -3 Q214 0 222 7 L-30 9 Z" fill="url(#lc-steel)" stroke="#475569" strokeWidth="1.2" />
      <path d="M-10 -3 L200 0" stroke="#fff" strokeOpacity=".85" strokeWidth="1.6" />
    </g>
  );
}

function SharedDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="lc-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset=".45" stopColor="#cbd5e1" /><stop offset="1" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id="lc-enamel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff5a6e" /><stop offset=".5" stopColor="#dc1f3c" /><stop offset="1" stopColor="#8c0f27" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function LaunchCeremony() {
  const [visible, setVisible] = useState(shouldShow);
  // idle -> cutting (scissors glide, snip, ribbon whips down) -> opening (doors part) -> gone
  const [phase, setPhase] = useState('idle');
  const [cut, setCut] = useState(null); // { sx, sy } screen position of the cut, once the ribbon is severed
  const [scissor, setScissor] = useState('follow'); // follow | snip | gone

  const wrapRef = useRef(null);
  const ribbonApi = useRef(null);
  const cursorRef = useRef(null);
  const phaseRef = useRef('idle');
  const mouse = useRef({ x: 0, y: 0, moved: false });
  const pos = useRef({ x: 0, y: 0 });
  const glide = useRef(null);
  const timers = useRef([]);

  const [confetti] = useState(() => Array.from({ length: 80 }).map((_, i) => ({
    id: i,
    dx: (Math.random() - 0.5) * 120,
    delay: Math.random() * 0.25,
    dur: 2.2 + Math.random() * 1.6,
    rot: Math.random() * 900 - 450,
    size: 6 + Math.random() * 8,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    round: i % 3 === 0,
  })));

  const later = useCallback((fn, ms) => { timers.current.push(setTimeout(fn, ms)); }, []);

  // lock page scroll while the ceremony is up
  useEffect(() => {
    if (!visible) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [visible]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Scissors cursor: eased follow + scripted glide, written straight to the DOM (no React re-renders per frame).
  useEffect(() => {
    if (!visible) return undefined;
    const startX = window.innerWidth / 2;
    const startY = window.innerHeight * 0.62;
    mouse.current = { x: startX, y: startY, moved: false };
    pos.current = { x: startX, y: startY };
    let raf = 0;

    const draw = (x, y, angle) => {
      const el = cursorRef.current;
      if (!el) return;
      el.style.transform = `translate3d(${x - TIP_X}px, ${y - TIP_Y}px, 0) rotate(${angle}deg)`;
      el.dataset.ready = '1'; // reveal only after the first positioned frame
    };

    const tick = (now) => {
      const g = glide.current;
      if (g) {
        const p = Math.min(1, (now - g.t0) / g.dur);
        const e = easeOut(p);
        pos.current.x = g.from.x + (g.to.x - g.from.x) * e;
        pos.current.y = g.from.y + (g.to.y - g.from.y) * e;
        draw(pos.current.x, pos.current.y, CURSOR_ANGLE + 8 * e);
        if (p >= 1) glide.current = null;
      } else if (phaseRef.current === 'idle') {
        pos.current.x += (mouse.current.x - pos.current.x) * 0.3;
        pos.current.y += (mouse.current.y - pos.current.y) * 0.3;
        const bob = mouse.current.moved ? 0 : Math.sin(now / 420) * 5;
        draw(pos.current.x, pos.current.y + bob, CURSOR_ANGLE);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onMove = (e) => {
      if (e.pointerType === 'touch') return;
      mouse.current = { x: e.clientX, y: e.clientY, moved: true };
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove); };
  }, [visible]);

  const startCut = useCallback((clientX) => {
    const api = ribbonApi.current;
    if (phaseRef.current !== 'idle' || !api) return;
    phaseRef.current = 'cutting';
    setPhase('cutting');
    markSeen();

    const target = api.pointAt(clientX);
    glide.current = {
      from: { ...pos.current },
      to: { x: target.x + TIP_TO_JAWS[0], y: target.y + TIP_TO_JAWS[1] },
      t0: performance.now(),
      dur: 520,
    };
    later(() => setScissor('snip'), 540);
    later(() => {
      // the first jaw-close severs the ribbon
      const c = ribbonApi.current?.cut(clientX);
      if (c) setCut({ sx: c.x, sy: c.y });
    }, 540 + 190);
    later(() => setScissor('gone'), 1750);
    later(() => { phaseRef.current = 'opening'; setPhase('opening'); }, 4400);
    later(() => { setVisible(false); }, 4400 + 1900);
  }, [later]);

  const onPointerDown = (e) => {
    if (e.target.closest('.lc-skip')) return;
    startCut(e.clientX);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startCut(window.innerWidth / 2);
    }
  };

  if (!visible) return null;

  const skip = () => { markSeen(); setVisible(false); };
  const base = import.meta.env.BASE_URL;

  return (
    <div
      className={`lc-root lc-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label="Official launch ceremony. Click to cut the ribbon."
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <SharedDefs />
      <div className="lc-door lc-door-left" />
      <div className="lc-door lc-door-right" />
      <div className="lc-glow" aria-hidden="true" />
      {Array.from({ length: 24 }).map((_, i) => (
        <span key={i} className="lc-star" aria-hidden="true"
          style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, animationDelay: `${(i % 7) * 0.4}s` }} />
      ))}

      <RibbonCanvas apiRef={ribbonApi} wrapRef={wrapRef} />

      <div className="lc-stage">
        <header className="lc-head">
          <div className="lc-logo-card">
            <img src={`${base}logo.dypiu.png`} alt="D Y Patil International University, Akurdi, Pune" />
          </div>
          <p className="lc-kicker">Grand Launch</p>
          <h1 className="lc-title">{PORTAL_NAME}</h1>
          <div className="lc-rule" aria-hidden="true"><span /><i /><span /></div>
        </header>

        <div className="lc-ribbon-wrap" ref={wrapRef} />

        <footer className="lc-foot">
          <p className="lc-date"><time dateTime={LAUNCH_DATE_ISO}>{LAUNCH_DATE_TEXT}</time></p>
          <p className="lc-hint">Join us in opening a new chapter in how we welcome talent to DYPIU</p>
        </footer>
      </div>

      {cut && (
        <div className="lc-reveal" aria-hidden="true">
          <h2 className="lc-reveal-name">{PORTAL_NAME}</h2>
          <span className="lc-reveal-rule" />
        </div>
      )}

      {cut && (
        <div className="lc-confetti" aria-hidden="true" style={{ left: cut.sx, top: cut.sy }}>
          <span className="lc-flash" />
          {confetti.map((c) => (
            <i key={c.id} style={{
              width: c.size, height: c.round ? c.size : c.size * 0.45,
              background: c.color, borderRadius: c.round ? '50%' : 2,
              animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`,
              '--dx': `${c.dx}vw`, '--rot': `${c.rot}deg`,
            }} />
          ))}
        </div>
      )}

      <div className={`lc-cursor lc-cursor-${scissor}`} ref={cursorRef} aria-hidden="true"
        style={{ width: CURSOR_W, height: CURSOR_H, transformOrigin: `${TIP_X}px ${TIP_Y}px` }}>
        <svg viewBox="-170 -90 400 180" width={CURSOR_W} height={CURSOR_H}>
          <g className="lc-sc-a"><Handle /><Blade /></g>
          <g className="lc-sc-b"><Handle flip /><Blade flip /></g>
          <circle r="9" fill="#e2e8f0" stroke="#475569" strokeWidth="2" />
          <circle r="3" fill="#475569" />
        </svg>
      </div>

      {phase === 'idle' && (
        <button type="button" className="lc-skip" onClick={skip}>Skip</button>
      )}
    </div>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';

const STYLE = `
.df { background: linear-gradient(180deg, #7a1c2b, #5d1220); color: #fff; border-top: 2px solid #d9a43c; font-family: Inter, 'DM Sans', 'Plus Jakarta Sans', system-ui, sans-serif; }
.df-inner { max-width: 1400px; margin: 0 auto; padding: 10px clamp(14px, 3vw, 44px); display: flex; align-items: center; justify-content: space-between; gap: 8px 24px; flex-wrap: wrap; font-size: .8rem; }
.df-copy { color: rgba(255,255,255,.85); }
.df-copy b { color: #fff; letter-spacing: .04em; }
.df-links { display: flex; align-items: center; gap: 4px 18px; flex-wrap: wrap; }
.df-links a { color: #fff; text-decoration: none; font-weight: 600; opacity: .9; }
.df-links a:hover { color: #f2b01e; opacity: 1; }
.df-dot { width: 3px; height: 3px; border-radius: 50%; background: #f2b01e; }
@media (max-width: 720px) { .df-inner { justify-content: center; text-align: center; } }
`;

function Footer() {
  return (
    <footer className="df">
      <style>{STYLE}</style>
      <div className="df-inner">
        <div className="df-copy">
          &copy; {new Date().getFullYear()} <b>D Y Patil International University</b>, Sector 29, Akurdi, Pune 411044
        </div>
        <div className="df-links">
          <Link to="/teaching">Teaching</Link>
          <span className="df-dot" />
          <Link to="/non-teaching">Non-Teaching</Link>
          <span className="df-dot" />
          <Link to="/advertisments">Advertisements</Link>
          <span className="df-dot" />
          <Link to="/login">Candidate Login</Link>
          <span className="df-dot" />
          <a href="mailto:careers@dypiu.ac.in">careers@dypiu.ac.in</a>
        </div>
      </div>
    </footer>
  );
}

export default Footer;

import React from 'react';
import { Link } from 'react-router-dom';

const STYLE = `
.df { background: #153D30; color: #fff; border-top: 1px solid rgba(255,255,255,.14); font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }
.df-inner { max-width: 1680px; margin: 0 auto; padding: 18px clamp(14px, 2.4vw, 44px); display: flex; align-items: center; justify-content: space-between; gap: 8px 24px; flex-wrap: wrap; font-size: .8rem; }
.df-copy { color: rgba(255,255,255,.85); }
.df-copy b { color: #fff; letter-spacing: .04em; }
.df-links { display: flex; align-items: center; gap: 4px 18px; flex-wrap: wrap; }
.df-links a { color: #fff; text-decoration: none; font-weight: 600; opacity: .9; }
.df-links a:hover { color: #FF8A00; opacity: 1; text-decoration: underline; }
.df-dot { width: 3px; height: 3px; border-radius: 50%; background: rgba(255,255,255,.35); }
@media (max-width: 720px) {
  .df-inner { padding: 9px 10px; display: grid; grid-template-columns: 1fr; gap: 7px; text-align: center; font-size: .66rem; }
  .df-copy { max-width: 360px; margin: 0 auto; line-height: 1.45; }
  .df-copy b { letter-spacing: 0; }
  .df-links { width: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; overflow: hidden; border: 1px solid rgba(255,255,255,.12); border-radius: 9px; background: rgba(255,255,255,.12); }
  .df-links a { min-width: 0; min-height: 28px; padding: 4px 3px; display: flex; align-items: center; justify-content: center; background: #153D30; font-size: .64rem; line-height: 1.15; overflow-wrap: anywhere; }
  .df-links a:nth-of-type(5) { grid-column: span 2; }
  .df-dot { display: none; }
}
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

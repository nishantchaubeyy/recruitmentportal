import React, { useContext, useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';

const STYLE = `
.dh { position: sticky; top: 0; z-index: 50; padding: 10px clamp(12px, 2.4vw, 44px) 12px; pointer-events: none; }
.dh-inner { pointer-events: auto; max-width: 1680px; margin: 0 auto; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 66px; padding: 0 16px 0 14px; background: rgba(255,255,255,.74); -webkit-backdrop-filter: blur(12px) saturate(160%); backdrop-filter: blur(12px) saturate(160%); border: 1px solid rgba(255,255,255,.65); border-radius: 14px; box-shadow: 0 14px 38px rgba(21,61,48,.22), 0 4px 10px rgba(21,61,48,.10), inset 0 1px 0 rgba(255,255,255,.7); }
.dh-brand { flex: 1; text-decoration: none; color: #0f172a; display: flex; align-items: center; gap: 12px; min-width: 0; line-height: 1.15; }
.dh-brand img { height: 46px; width: auto; flex-shrink: 0; display: block; }
.dh-type { flex: 1; min-width: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-weight: 800; color: #000; text-transform: uppercase; font-size: clamp(1.1rem, 1.7vw, 1.45rem); line-height: 1.1; letter-spacing: .03em; display: flex; align-items: center; min-height: 1.2em; }
.dh-type.full { font-size: clamp(.8rem, 1.45vw, 1.2rem); letter-spacing: .05em; }
@media (min-width: 700px) { .dh-type span { white-space: nowrap; } }
.dh-caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 3px; background: #0593D9; vertical-align: middle; animation: dhblink 1s steps(1) infinite; }
@keyframes dhblink { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .dh-caret { animation: none; } }
.dh-nav { display: flex; align-items: center; gap: clamp(12px, 2.4vw, 32px); flex-shrink: 0; }
.dh-login { background: #08A064; color: #fff; border: 0; border-radius: 999px; font: inherit; font-weight: 800; font-size: .88rem; letter-spacing: .06em; text-transform: uppercase; padding: 9px 22px; cursor: pointer; transition: transform .15s, background .15s; }
.dh-login:hover { background: #078052; transform: translateY(-1px); }
.dh-ad { position: relative; overflow: hidden; display: inline-flex; align-items: center; gap: 8px; text-decoration: none; font-weight: 800; font-size: .86rem; letter-spacing: .06em; text-transform: uppercase; color: #fff; background: #FF8A00; border-radius: 999px; padding: 10px 18px; white-space: nowrap; animation: dhglow 1.8s ease-in-out infinite; }
.dh-ad::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #fff; animation: dhdot 1.2s ease-in-out infinite; }
.dh-ad::after { content: ''; position: absolute; top: 0; bottom: 0; left: -60%; width: 40%; background: linear-gradient(100deg, transparent, rgba(255,255,255,.55), transparent); transform: skewX(-20deg); animation: dhshine 2.4s ease-in-out infinite; }
.dh-ad:hover { animation: none; background: #FF8A00; color: #fff; box-shadow: 0 6px 18px rgba(255,138,0,.5); }
.dh-ad:focus-visible { outline: 3px solid #0593D9; outline-offset: 2px; }
@keyframes dhglow { 0%, 100% { box-shadow: 0 0 0 0 rgba(255,138,0,.55), 0 2px 8px rgba(255,138,0,.25); } 50% { box-shadow: 0 0 0 9px rgba(255,138,0,0), 0 4px 18px rgba(255,138,0,.55); } }
@keyframes dhdot { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.7); } }
@keyframes dhshine { 0% { left: -60%; } 55%, 100% { left: 130%; } }
.dh-vac { position: relative; }
.dh-vacbtn { display: inline-flex; align-items: center; gap: 8px; font: inherit; font-weight: 700; font-size: .9rem; letter-spacing: 0; text-transform: none; color: #153D30; background: #fff; border: 1px solid #E2EAE5; border-radius: 999px; padding: 9px 16px; cursor: pointer; transition: background .15s, border-color .15s; }
.dh-vacbtn:hover, .dh-vacbtn[aria-expanded="true"] { background: #F5F8F6; border-color: #08A064; color: #078052; }
.dh-vacbtn:focus-visible { outline: 3px solid #0593D9; outline-offset: 2px; }
.dh-vacmenu { width: 200px; }
.dh-user { position: relative; }
.dh-avatar { width: 40px; height: 40px; border-radius: 50%; border: 2px solid #08A064; background: #08A064; color: #fff; font: inherit; font-weight: 800; font-size: .95rem; cursor: pointer; display: grid; place-items: center; padding: 0; transition: box-shadow .2s; }
.dh-avatar:hover, .dh-avatar[aria-expanded="true"] { box-shadow: 0 0 0 4px rgba(5,147,217,.25); }
.dh-menu { position: absolute; right: 0; top: calc(100% + 10px); width: 280px; background: #fff; color: #263238; border: 1px solid #E2EAE5; border-radius: 12px; box-shadow: 0 18px 44px rgba(21,61,48,.18); padding: 8px; animation: dhpop .14s ease-out; }
@keyframes dhpop { from { opacity: 0; transform: translateY(-6px) scale(.98); } to { opacity: 1; transform: none; } }
.dh-who { padding: 12px 12px 12px; border-bottom: 1px solid #E2EAE5; margin-bottom: 6px; }
.dh-who b { display: block; font-size: 1rem; color: #153D30; }
.dh-who span { display: block; font-size: .8rem; color: #64748B; word-break: break-all; margin-top: 2px; }
.dh-role { display: inline-block !important; margin-top: 8px !important; padding: 3px 10px; border-radius: 999px; background: #E5EEE9; color: #078052 !important; font-size: .68rem !important; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.dh-item { display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 8px; color: #263238; text-decoration: none; font: inherit; font-weight: 600; font-size: .92rem; letter-spacing: 0; text-transform: none; background: none; border: 0; cursor: pointer; text-align: left; }
.dh-item:hover { background: #F5F8F6; color: #078052; }
.dh-item:focus-visible { outline: 2px solid #0593D9; outline-offset: -2px; }
.dh-item svg { flex-shrink: 0; color: #64748B; }
.dh-item:hover svg { color: #08A064; }
.dh-item.danger { color: #b42318; }
.dh-item.danger:hover { background: #fef3f2; color: #b42318; }
.dh-item.danger svg { color: #b42318; }
.dh-sep { height: 1px; background: #E2EAE5; margin: 6px 0; }
@media (max-width: 560px) {
  .dh { padding: 8px 10px 10px; }
  .dh-inner { height: auto; min-height: 56px; padding-top: 6px; padding-bottom: 6px; border-radius: 12px; }
  .dh-brand { gap: 9px; }
  .dh-brand img { height: 44px; }
  .dh-type { font-size: 1.2rem; min-height: 2.2em; }
  .dh-type.full { font-size: .74rem; letter-spacing: .03em; }
  .dh-login { padding: 8px 14px; font-size: .78rem; }
  .dh-ad { padding: 7px 11px; font-size: .68rem; letter-spacing: .03em; }
  .dh-ad::before { display: none; }
  .dh-avatar { width: 38px; height: 38px; }
}
`;

const SHORT = 'DYPIU';
const FULL = 'D Y Patil International University';

// Shows "DYPIU", then types out the full university name, then deletes back and repeats.
function TypingBrand() {
  const [text, setText] = useState(SHORT);
  const [full, setFull] = useState(false);

  useEffect(() => {
    let timer;
    const wait = (fn, ms) => { timer = setTimeout(fn, ms); };
    const type = (target, i, done) => {
      setText(target.slice(0, i));
      if (i < target.length) wait(() => type(target, i + 1, done), 70);
      else done();
    };
    const erase = (current, done) => {
      setText(current);
      if (current.length > 0) wait(() => erase(current.slice(0, -1), done), 35);
      else done();
    };
    const toFull = () => erase(SHORT.slice(0, -1), () => { setFull(true); type(FULL, 1, () => wait(toShort, 5000)); });
    const toShort = () => erase(FULL.slice(0, -1), () => { setFull(false); type(SHORT, 1, () => wait(toFull, 4000)); });
    wait(toFull, 3500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span className={`dh-type${full ? ' full' : ''}`} aria-hidden="true">
      <span>{text}<i className="dh-caret" /></span>
    </span>
  );
}

const Ico = ({ d }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const IUser = <Ico d={<><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>} />;
const IShield = <Ico d={<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />} />;
const IGrid = <Ico d={<><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></>} />;
const IFolder = <Ico d={<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />} />;
const IOut = <Ico d={<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></>} />;

const ROLE_LABEL = {
  SUPER_ADMIN: 'Super Administrator', ADMIN: 'Administrator', HR_ADMIN: 'HR Administrator',
  HR_USER: 'HR Officer', COMMITTEE_MEMBER: 'Committee Member', APPLICANT: 'Candidate'
};

function Header() {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasDocRequests, setHasDocRequests] = useState(false);
  const wrapRef = useRef(null);
  const [vacOpen, setVacOpen] = useState(false);
  const vacRef = useRef(null);

  useEffect(() => {
    if (user && user.role === 'APPLICANT') {
      apiRequest('/documents/my')
        .then((data) => {
          // Show "My Documents" only when HR has requested documents.
          const hasActive = Array.isArray(data) && data.some((r) =>
            ['PENDING', 'PARTIALLY_UPLOADED', 'REJECTED'].includes(r.status) && Array.isArray(r.items) && r.items.length > 0
          );
          setHasDocRequests(hasActive);
        })
        .catch(() => setHasDocRequests(false));
    } else {
      setHasDocRequests(false);
    }
  }, [user]);

  useEffect(() => { setMenuOpen(false); setVacOpen(false); }, [location.pathname]);

  useEffect(() => {
    if (!vacOpen) return undefined;
    const onDown = (e) => { if (vacRef.current && !vacRef.current.contains(e.target)) setVacOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setVacOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [vacOpen]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/');
  };

  const isStaff = user && user.role !== 'APPLICANT';
  const displayName = user?.name || user?.email || 'User';
  const initials = displayName.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'U';
  const go = (path) => { setMenuOpen(false); navigate(path); };

  return (
    <header className="dh">
      <style>{STYLE}</style>
      <div className="dh-inner">
        <Link to="/" className="dh-brand" aria-label="D Y Patil International University">
          <img src={`${import.meta.env.BASE_URL}dypiu-crest-only.png`} alt="" />
          <TypingBrand />
        </Link>

        <nav className="dh-nav">
          <Link to="/advertisments" className="dh-ad">Advertisements</Link>
          <div className="dh-vac" ref={vacRef}>
            <button type="button" className="dh-vacbtn" onClick={() => setVacOpen((o) => !o)} aria-haspopup="menu" aria-expanded={vacOpen}>
              Vacancies
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transition: 'transform .15s', transform: vacOpen ? 'rotate(180deg)' : 'none' }}><polyline points="6 9 12 15 18 9" /></svg>
            </button>
            {vacOpen && (
              <div className="dh-menu dh-vacmenu" role="menu">
                <button type="button" role="menuitem" className="dh-item" onClick={() => { setVacOpen(false); navigate('/teaching'); }}>Teaching</button>
                <button type="button" role="menuitem" className="dh-item" onClick={() => { setVacOpen(false); navigate('/non-teaching'); }}>Non-Teaching</button>
                <div className="dh-sep" />
                <button type="button" role="menuitem" className="dh-item" onClick={() => { setVacOpen(false); navigate('/'); }}>All openings</button>
              </div>
            )}
          </div>
          {!user ? (
            <button type="button" className="dh-login" onClick={() => navigate('/login')}>Login</button>
          ) : (
            <div className="dh-user" ref={wrapRef}>
              <button
                type="button"
                className="dh-avatar"
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Account menu"
                title={displayName}
              >
                {initials}
              </button>

              {menuOpen && (
                <div className="dh-menu" role="menu">
                  <div className="dh-who">
                    <b>{displayName}</b>
                    {user.email && <span>{user.email}</span>}
                    <span className="dh-role">{ROLE_LABEL[user.role] || user.role}</span>
                  </div>

                  <button type="button" role="menuitem" className="dh-item" onClick={() => go(isStaff ? '/admin/profile' : '/applicant/dashboard')}>
                    {IUser} Manage Account
                  </button>
                  {isStaff ? (
                    <button type="button" role="menuitem" className="dh-item" onClick={() => go(user.role === 'COMMITTEE_MEMBER' ? '/committee/dashboard' : '/admin/dashboard')}>
                      {IShield} Admin Panel
                    </button>
                  ) : (
                    <button type="button" role="menuitem" className="dh-item" onClick={() => go('/applicant/dashboard')}>
                      {IGrid} My Applications
                    </button>
                  )}
                  {user.role === 'APPLICANT' && hasDocRequests && (
                    <button type="button" role="menuitem" className="dh-item" onClick={() => go('/applicant/documents')}>
                      {IFolder} My Documents
                    </button>
                  )}

                  <div className="dh-sep" />
                  <button type="button" role="menuitem" className="dh-item danger" onClick={handleLogout}>
                    {IOut} Sign out
                  </button>
                </div>
              )}
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}

export default Header;

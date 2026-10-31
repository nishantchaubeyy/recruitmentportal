import React, { useContext, useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';

const STYLE = `
.dh { background: linear-gradient(180deg, #7a1c2b, #651523); position: sticky; top: 0; z-index: 50; box-shadow: 0 2px 14px rgba(0,0,0,.28); border-bottom: 2px solid #d9a43c; }
.dh-inner { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 clamp(14px, 3vw, 44px); height: 64px; }
.dh-brand { text-decoration: none; color: #fff; display: flex; flex-direction: column; justify-content: center; min-width: 0; line-height: 1.1; }
.dh-brand b { font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: clamp(.95rem, 2.2vw, 1.55rem); font-weight: 800; letter-spacing: .14em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dh-brand small { color: #f2b01e; font-size: .64rem; font-weight: 700; letter-spacing: .32em; text-transform: uppercase; margin-top: 3px; }
.dh-nav { display: flex; align-items: center; gap: clamp(12px, 2.4vw, 32px); flex-shrink: 0; }
.dh-link { color: #fff; text-decoration: none; font-weight: 600; font-size: .98rem; padding: 6px 2px; border-bottom: 2px solid transparent; transition: color .2s, border-color .2s; }
.dh-link:hover, .dh-link.active { color: #f2b01e; border-color: #f2b01e; }
.dh-login { background: #f2b01e; color: #4a0f1a; border: 0; border-radius: 999px; font: inherit; font-weight: 800; font-size: .88rem; letter-spacing: .06em; text-transform: uppercase; padding: 9px 22px; cursor: pointer; transition: transform .15s, background .15s; }
.dh-login:hover { background: #ffc94a; transform: translateY(-1px); }
.dh-user { position: relative; }
.dh-avatar { width: 42px; height: 42px; border-radius: 50%; border: 2px solid #f2b01e; background: #4a0f1a; color: #f2b01e; font: inherit; font-weight: 800; font-size: .95rem; cursor: pointer; display: grid; place-items: center; padding: 0; transition: box-shadow .2s; }
.dh-avatar:hover, .dh-avatar[aria-expanded="true"] { box-shadow: 0 0 0 4px rgba(242,176,30,.28); }
.dh-menu { position: absolute; right: 0; top: calc(100% + 12px); width: 280px; background: #1c1917; color: #f5f5f4; border: 1px solid rgba(242,176,30,.35); border-radius: 16px; box-shadow: 0 24px 60px rgba(0,0,0,.45); padding: 8px; animation: dhpop .14s ease-out; }
@keyframes dhpop { from { opacity: 0; transform: translateY(-6px) scale(.98); } to { opacity: 1; transform: none; } }
.dh-who { padding: 12px 12px 12px; border-bottom: 1px solid rgba(255,255,255,.1); margin-bottom: 6px; }
.dh-who b { display: block; font-size: 1rem; }
.dh-who span { display: block; font-size: .8rem; color: #a8a29e; word-break: break-all; margin-top: 2px; }
.dh-role { display: inline-block !important; margin-top: 8px !important; padding: 2px 10px; border-radius: 999px; background: rgba(242,176,30,.15); color: #f2b01e !important; font-size: .68rem !important; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.dh-item { display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; color: #f5f5f4; text-decoration: none; font: inherit; font-weight: 600; font-size: .95rem; background: none; border: 0; cursor: pointer; text-align: left; }
.dh-item:hover { background: rgba(255,255,255,.08); }
.dh-item svg { flex-shrink: 0; color: #a8a29e; }
.dh-item.danger { color: #f87171; }
.dh-item.danger svg { color: #f87171; }
.dh-sep { height: 1px; background: rgba(255,255,255,.1); margin: 6px 0; }
@media (max-width: 560px) {
  .dh-inner { height: 58px; }
  .dh-brand b { letter-spacing: .06em; font-size: .82rem; }
  .dh-brand small { letter-spacing: .2em; font-size: .56rem; }
  .dh-link { font-size: .85rem; }
  .dh-login { padding: 8px 14px; font-size: .78rem; }
  .dh-avatar { width: 38px; height: 38px; }
}
`;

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

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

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
        <Link to="/" className="dh-brand" aria-label="D Y Patil International University - Recruitment Portal">
          <b>D Y Patil International University</b>
          <small>Recruitment Portal</small>
        </Link>

        <nav className="dh-nav">
          <Link to="/advertisments" className={`dh-link${location.pathname === '/advertisments' || location.pathname === '/advertisements' ? ' active' : ''}`}>
            Advertisements
          </Link>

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

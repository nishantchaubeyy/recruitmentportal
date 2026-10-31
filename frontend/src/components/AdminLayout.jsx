import React, { useState, useEffect, useContext } from 'react';
import { useLocation } from 'react-router-dom';
import AdminSidebar from './AdminSidebar';
import AdminTopBar from './AdminTopBar';
import { AuthContext } from '../context/AuthContext';
import { apiRequest } from '../utils/api';
import '../styles/admin-theme.css';

function AdminLayout({ children }) {
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const [mail, setMail] = useState(null);

  // HR screens warn loudly when e-mail is not set up, because candidates would silently get nothing.
  useEffect(() => {
    if (!user || user.role === 'COMMITTEE_MEMBER' || user.mustChangePassword) return;
    apiRequest('/admin/email/status').then(setMail).catch(() => {});
  }, [user?.id, user?.role, user?.mustChangePassword]);

  // Close the mobile drawer whenever the page changes.
  useEffect(() => { setNavOpen(false); }, [location.pathname]);

  return (
    <div className="admin-layout-container ap-shell">
      <AdminSidebar open={navOpen} onClose={() => setNavOpen(false)} />
      {navOpen && <div className="ap-backdrop no-print" onClick={() => setNavOpen(false)} />}

      <div className="admin-main-wrapper ap-main">
        <AdminTopBar onMenu={() => setNavOpen(true)} />
        {mail && mail.configured === false && (
          <div className="ap-mailbar no-print">
            <strong>E-mail is not configured.</strong> Candidates will not receive status updates, interview invitations or offers until SMTP / ZeptoMail settings are added on the server.
          </div>
        )}
        <main className="admin-content-area ap-content">{children}</main>
      </div>
    </div>
  );
}

export default AdminLayout;

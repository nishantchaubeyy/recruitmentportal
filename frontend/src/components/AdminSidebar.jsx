import React, { useContext } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import {
  IconDashboard, IconBriefcase, IconFileText, IconCalendar, IconUserCheck,
  IconBarChart, IconUsers, IconLogOut, IconFolder, IconShield, IconCheckCircle, IconSearch, IconDownload
} from './icons/AdminIcons';

// Each entry is shown only when the signed-in role holds the permission (the server enforces it too).
export const NAV_GROUPS = [
  {
    title: 'Workspace',
    items: [
      { label: 'Dashboard', path: '/admin/dashboard', icon: IconDashboard, perm: 'dashboard.view' },
      { label: 'Reports', path: '/admin/reports', icon: IconBarChart, perm: 'reports.view' }
    ]
  },
  {
    title: 'Recruitment',
    items: [
      { label: 'Vacancies', path: '/admin/jobs', icon: IconBriefcase, perm: 'vacancies.view' },
      { label: 'Advertisements', path: '/admin/schools', icon: IconFileText, perm: 'vacancies.view' },
      { label: 'Applications', path: '/admin/applications', icon: IconFileText, perm: 'applications.view' },
      { label: 'Interested Applicants', path: '/admin/vacancy-interests', icon: IconUserCheck, perm: 'interests.view' },
      { label: 'Document Verification', path: '/admin/documents', icon: IconFolder, perm: 'documents.verify' },
      { label: 'Offers & Onboarding', path: '/admin/offers', icon: IconCheckCircle, perm: 'offers.manage' },
      { label: 'Talent Pool', path: '/admin/talent-pool', icon: IconSearch, perm: 'talent.manage' }
    ]
  },
  {
    title: 'Interviews',
    items: [
      { label: 'Interviews', path: '/admin/interviews', icon: IconCalendar, perm: 'interviews.manage' },
      { label: 'Interview Panels', path: '/admin/interview-panels', icon: IconUsers, perm: 'panels.manage' },
      { label: 'All Evaluations', path: '/admin/evaluations', icon: IconBarChart, perm: 'interviews.manage' },
      { label: 'Scoring Rubrics', path: '/admin/rubrics', icon: IconFileText, perm: 'rubrics.manage' },
      { label: 'My Evaluations', path: '/committee/dashboard', icon: IconUserCheck, perm: 'evaluations.submit' }
    ]
  },
  {
    title: 'Administration',
    items: [
      { label: 'Users & Roles', path: '/admin/users', icon: IconUsers, perm: 'users.view' },
      { label: 'Audit Logs', path: '/admin/audit-logs', icon: IconShield, perm: 'audit.view' },
      { label: 'E-mail Templates', path: '/admin/email-templates', icon: IconDownload, perm: 'templates.manage' }
    ]
  }
];

function AdminSidebar({ open, onClose }) {
  const { user, logout, can } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');

  const initials = (user?.name || 'HR').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <aside className={`admin-sidebar ap-sidebar no-print${open ? ' ap-open' : ''}`}>
      <Link to={user?.role === 'COMMITTEE_MEMBER' ? '/committee/dashboard' : '/admin/dashboard'} className="ap-brand" onClick={onClose}>
        <img src={`${import.meta.env.BASE_URL}logo.dypiu.png`} alt="DYPIU" className="ap-brand-logo" />
        <div>
          <div className="ap-brand-name">Recruitment</div>
          <div className="ap-brand-sub">DYPIU HR Console</div>
        </div>
      </Link>

      <nav className="ap-nav">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((i) => can(i.perm) && (!i.roles || i.roles.includes(user?.role)));
          if (items.length === 0) return null;
          return (
            <div key={group.title} className="ap-nav-group">
              <div className="ap-nav-title">{group.title}</div>
              {items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.path);
                return (
                  <Link key={item.path} to={item.path} className={`ap-nav-link${active ? ' active' : ''}`} onClick={onClose}>
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="ap-user">
        <div className="ap-avatar">{initials}</div>
        <div className="ap-user-meta">
          <div className="ap-user-name">{user?.name || 'Staff'}</div>
          <div className="ap-user-role">{(user?.role || '').replace(/_/g, ' ')}</div>
        </div>
        <Link to="/admin/profile" className="ap-icon-btn" title="My account" aria-label="My account" onClick={onClose}>
          <IconUsers size={16} />
        </Link>
        <button onClick={handleLogout} className="ap-icon-btn" title="Sign out" aria-label="Sign out">
          <IconLogOut size={16} />
        </button>
      </div>
    </aside>
  );
}

export default AdminSidebar;

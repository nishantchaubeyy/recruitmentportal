import React, { useState, useContext } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { IconSearch } from './icons/AdminIcons';
import NotificationBell from './NotificationBell';

const TITLES = [
  ['/admin/jobs/create', 'Post New Vacancy'],
  ['/admin/jobs/edit', 'Edit Vacancy'],
  ['/admin/jobs/', 'Vacancy Details'],
  ['/admin/jobs', 'Vacancies'],
  ['/admin/schools', 'Advertisements'],
  ['/admin/applications/', 'Candidate Dossier'],
  ['/admin/applications', 'Applications'],
  ['/admin/interview-panels', 'Interview Panels'],
  ['/admin/interviews', 'Interviews'],
  ['/admin/vacancy-interests', 'Interested Applicants'],
  ['/admin/reports', 'Analytics & Reports'],
  ['/admin/offers', 'Offers & Onboarding'],
  ['/admin/talent-pool', 'Talent Pool'],
  ['/admin/rubrics', 'Scoring Rubrics'],
  ['/admin/evaluations', 'All Evaluations'],
  ['/admin/email-templates', 'E-mail Templates'],
  ['/admin/profile', 'My Account'],
  ['/admin/users', 'Users & Roles'],
  ['/admin/audit-logs', 'Audit Logs'],
  ['/admin/documents', 'Document Verification'],
  ['/committee/dashboard', 'My Evaluations']
];

function AdminTopBar({ onMenu }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { can } = useContext(AuthContext);
  const [term, setTerm] = useState('');

  const title = (TITLES.find(([p]) => location.pathname.startsWith(p)) || [null, 'Dashboard'])[1];

  const submit = (e) => {
    e.preventDefault();
    if (term.trim()) navigate(`/admin/applications?search=${encodeURIComponent(term.trim())}`);
  };

  return (
    <header className="admin-topbar ap-topbar no-print">
      <button className="ap-menu-btn" onClick={onMenu} aria-label="Open menu">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <h1 className="ap-title">{title}</h1>

      {can('applications.view') && (
        <form onSubmit={submit} className="ap-search">
          <IconSearch size={16} color="#94a3b8" />
          <input type="text" placeholder="Search candidates, application ID…" value={term} onChange={(e) => setTerm(e.target.value)} />
        </form>
      )}
      <NotificationBell />
    </header>
  );
}

export default AdminTopBar;

/**
 * Role-based access control: the single source of truth for what each staff role may do.
 *
 * Routes ask for a PERMISSION (requirePermission) rather than naming roles, and the same
 * matrix is served to the admin UI (GET /admin/rbac/roles, GET /auth/me) so the sidebar,
 * route guards and buttons can never disagree with the server.
 *
 * The legacy `ADMIN` role is treated exactly like SUPER_ADMIN.
 */

const PERMISSIONS = {
  'dashboard.view': { group: 'Dashboard', label: 'View the HR dashboard' },

  'vacancies.view': { group: 'Vacancies', label: 'View vacancies' },
  'vacancies.manage': { group: 'Vacancies', label: 'Create, edit, publish and close vacancies' },
  'vacancies.approve': { group: 'Vacancies', label: 'Approve, publish or send back vacancies, and extend deadlines' },
  'advertisements.manage': { group: 'Vacancies', label: 'Upload and remove advertisement posters' },
  'interests.view': { group: 'Vacancies', label: 'View interested applicants and notify them' },

  'applications.view': { group: 'Applications', label: 'View applications and candidate dossiers' },
  'applications.screen': { group: 'Applications', label: 'Move applications through screening (review, shortlist, reject)' },
  'applications.bulk': { group: 'Applications', label: 'Run bulk actions on many applications at once' },
  'applications.decide': { group: 'Applications', label: 'Make final selection decisions' },
  'candidates.delete': { group: 'Applications', label: 'Permanently delete a candidate and all their data' },

  'offers.manage': { group: 'Applications', label: 'Issue offers and run joining / onboarding' },
  'talent.manage': { group: 'Applications', label: 'Search the talent pool and invite past candidates' },
  'documents.verify': { group: 'Documents', label: 'Request, verify and approve candidate documents' },

  'interviews.view': { group: 'Interviews', label: 'View interviews' },
  'interviews.manage': { group: 'Interviews', label: 'Schedule, reschedule and cancel interviews' },
  'panels.manage': { group: 'Interviews', label: 'Manage interview panels and their members' },
  'rubrics.manage': { group: 'Interviews', label: 'Design interview scoring rubrics' },
  'evaluations.submit': { group: 'Interviews', label: 'Evaluate assigned candidates as a panel member' },

  'reports.view': { group: 'Reports', label: 'View and export recruitment reports' },
  'reports.schedule': { group: 'Reports', label: 'Schedule reports to be e-mailed automatically' },
  'templates.manage': { group: 'Administration', label: 'Edit e-mail templates' },

  'audit.view': { group: 'Administration', label: 'View and verify the audit log' },
  'users.view': { group: 'Administration', label: 'View staff accounts and role assignments' },
  'users.manage': { group: 'Administration', label: 'Create, edit, enable/disable accounts and change roles' }
};

const ALL = Object.keys(PERMISSIONS);

const ROLES = {
  SUPER_ADMIN: {
    label: 'Super Administrator',
    description: 'Full control of the portal, including staff accounts, role assignments and permanent deletions.',
    permissions: ALL
  },
  HR_ADMIN: {
    label: 'HR Administrator',
    description: 'Runs recruitment end to end: drafts vacancies (a Super Administrator approves them), screening, final decisions, offers, interviews and reports. Can see staff accounts but not change them.',
    permissions: ALL.filter((p) => !['users.manage', 'candidates.delete', 'vacancies.approve'].includes(p))
  },
  HR_USER: {
    label: 'HR Officer',
    description: 'Day-to-day processing: screens applications, verifies documents and schedules interviews. Cannot publish vacancies or make final decisions.',
    permissions: [
      'dashboard.view', 'vacancies.view', 'interests.view',
      'applications.view', 'applications.screen', 'applications.bulk',
      'documents.verify',
      'interviews.view', 'interviews.manage',
      'reports.view'
    ]
  },
  COMMITTEE_MEMBER: {
    label: 'Selection Committee Member',
    description: 'Sees only the candidates of interviews they sit on, and records their evaluation. No access to the HR workspace.',
    permissions: ['interviews.view', 'evaluations.submit']
  }
};

// Legacy accounts created before SUPER_ADMIN / HR_ADMIN were split.
ROLES.ADMIN = { ...ROLES.SUPER_ADMIN, label: 'Administrator (legacy)', legacy: true,
  description: 'Legacy role with Super Administrator rights. Re-assign to Super Administrator or HR Administrator.' };

/** Roles that can be assigned to a new or existing staff account. */
const ASSIGNABLE_ROLES = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_USER', 'COMMITTEE_MEMBER'];

function permissionsFor(role) {
  return ROLES[role]?.permissions || [];
}

function hasPermission(role, permission) {
  return permissionsFor(role).includes(permission);
}

module.exports = { PERMISSIONS, ROLES, ASSIGNABLE_ROLES, permissionsFor, hasPermission };

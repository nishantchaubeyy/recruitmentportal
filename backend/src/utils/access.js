const prisma = require('../services/prisma');
const { ADMIN_ROLES } = require('../config');

const isAdminRole = (role) => ADMIN_ROLES.includes(role);
const isCommittee = (role) => role === 'COMMITTEE_MEMBER';

/**
 * A committee member is a User; a panel member is a PanelMember row. They are the same person when the e-mail
 * matches, so "sits on this interview" means: an active PanelMember with this e-mail is selected for it, and the
 * person has not recused themselves.
 */
const interviewsOfMember = (email, extra = {}) => ({
  status: { not: 'CANCELLED' },
  selectedMembers: { some: { member: { email: { equals: String(email || '').trim(), mode: 'insensitive' }, isActive: true } } },
  recusals: { none: { email: { equals: String(email || '').trim(), mode: 'insensitive' } } },
  ...extra
});

async function committeeAssignedToApplication(user, applicationId) {
  const found = await prisma.interview.findFirst({
    where: interviewsOfMember(user.email, {
      OR: [{ applicationId }, { candidates: { some: { applicationId } } }]
    }),
    select: { id: true }
  });
  return Boolean(found);
}

async function committeeAssignedToApplicant(user, applicantId) {
  const found = await prisma.interview.findFirst({
    where: interviewsOfMember(user.email, {
      OR: [{ candidateId: applicantId }, { candidates: { some: { candidateId: applicantId } } }]
    }),
    select: { id: true }
  });
  return Boolean(found);
}

/** Is the user an active, non-recused panel member of this interview? */
async function isPanelistOf(user, interviewId) {
  const found = await prisma.interview.findFirst({ where: interviewsOfMember(user.email, { id: interviewId }), select: { id: true } });
  return Boolean(found);
}

/**
 * Can this user read the given application (and its documents)?
 * - applicants: only their own
 * - HR/admin roles: everything
 * - committee: only assigned interviews
 */
async function canReadApplication(user, application) {
  if (!user || !application) return false;
  if (user.role === 'APPLICANT') return user.applicantId === application.applicantId;
  if (isAdminRole(user.role)) return true;
  if (isCommittee(user.role)) return committeeAssignedToApplication(user, application.id);
  return false;
}

module.exports = {
  isAdminRole,
  isCommittee,
  interviewsOfMember,
  committeeAssignedToApplication,
  committeeAssignedToApplicant,
  isPanelistOf,
  canReadApplication
};

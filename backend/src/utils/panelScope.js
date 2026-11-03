const TYPES = ['TEACHING', 'NON_TEACHING'];

const strings = (v, max = 200) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, max) : []);

/** Normalises client input to {types, departments, jobIds}; empty lists mean "no restriction". */
function sanitizeScope(input) {
  const raw = typeof input === 'string' ? (() => { try { return JSON.parse(input); } catch { return {}; } })() : (input || {});
  const types = strings(raw.types).filter((t) => TYPES.includes(t));
  const departments = strings(raw.departments);
  const jobIds = strings(raw.jobIds);
  return { types, departments, jobIds };
}

const isUnrestricted = (s) => !s.types.length && !s.departments.length && !s.jobIds.length;

const parseScope = (member) => sanitizeScope(member?.scope);

/**
 * May this panelist sit on interviews for this vacancy?
 * The category must match; then, if departments or specific vacancies are listed, the vacancy must match one of them.
 */
function memberEligibleForJob(member, job) {
  const s = parseScope(member);
  if (isUnrestricted(s) || !job) return true;
  if (s.types.length && !s.types.includes(job.type)) return false;
  if (!s.departments.length && !s.jobIds.length) return true;
  const dept = String(job.department || '').trim().toLowerCase();
  return s.jobIds.includes(job.id) || s.departments.some((d) => d.toLowerCase() === dept);
}

/** Names of the given members that may not panel this vacancy. */
async function ineligibleMembers(prisma, memberIds, job) {
  if (!job || !memberIds?.length) return [];
  const members = await prisma.panelMember.findMany({ where: { id: { in: memberIds } } });
  return members.filter((m) => !memberEligibleForJob(m, job)).map((m) => m.name);
}

const ineligibleMessage = (names, job) =>
  `${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} not assigned to panel ${job.position || 'this vacancy'} (${job.vacancyNumber || job.department}). Update their panel scope in Interview Panels or pick someone else.`;

module.exports = { sanitizeScope, parseScope, memberEligibleForJob, ineligibleMembers, ineligibleMessage };

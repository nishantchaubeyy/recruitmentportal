export const emptyScope = () => ({ types: [], departments: [], jobIds: [] });

export function parseScope(raw) {
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
    return { types: s.types || [], departments: s.departments || [], jobIds: s.jobIds || [] };
  } catch {
    return emptyScope();
  }
}

/** Mirrors the server rule: category must match, then department or specific vacancy if any are listed. */
export function memberEligibleForJob(member, job) {
  const s = parseScope(member?.scope);
  if (!job || (!s.types.length && !s.departments.length && !s.jobIds.length)) return true;
  if (s.types.length && !s.types.includes(job.type)) return false;
  if (!s.departments.length && !s.jobIds.length) return true;
  const dept = String(job.department || '').trim().toLowerCase();
  return s.jobIds.includes(job.id) || s.departments.some((d) => d.toLowerCase() === dept);
}

const TYPE_LABEL = { TEACHING: 'Teaching', NON_TEACHING: 'Non-Teaching' };

export function describeScope(raw, jobs = []) {
  const s = parseScope(raw);
  const parts = [];
  if (s.types.length) parts.push(s.types.map((t) => TYPE_LABEL[t] || t).join(' + '));
  if (s.departments.length) parts.push(s.departments.join(', '));
  if (s.jobIds.length) {
    parts.push(s.jobIds.map((id) => jobs.find((j) => j.id === id)?.vacancyNumber || 'vacancy').join(', '));
  }
  return parts.length ? parts : ['All vacancies'];
}

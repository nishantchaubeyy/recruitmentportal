const prisma = require('./prisma');

const FUNNEL = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED'];
const CATEGORIES = ['UR', 'OBC', 'SC', 'ST', 'EWS'];
const DAY = 86400000;

const parse = (raw) => { try { return JSON.parse(raw || '{}') || {}; } catch { return {}; } };
const round1 = (n) => Math.round(n * 10) / 10;
const avg = (a) => (a.length ? round1(a.reduce((s, x) => s + x, 0) / a.length) : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return round1(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};

/**
 * Recruitment analytics for submitted applications (drafts excluded).
 * filters: { from, to, type, department }
 */
async function buildAnalytics(filters = {}) {
  const where = {
    status: { not: 'DRAFT' },
    ...(filters.type ? { job: { type: filters.type } } : {}),
    ...(filters.department ? { job: { ...(filters.type ? { type: filters.type } : {}), department: filters.department } } : {}),
    ...((filters.from || filters.to) ? { submittedAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } } : {})
  };

  const apps = await prisma.application.findMany({
    where,
    select: {
      id: true, status: true, submittedAt: true, createdAt: true, personalInfo: true,
      job: { select: { id: true, position: true, department: true, type: true } },
      statusHistory: { select: { previousStatus: true, newStatus: true, changedAt: true }, orderBy: { changedAt: 'asc' } }
    }
  });

  // ---- funnel: how many ever reached each stage ----
  const reached = Object.fromEntries(FUNNEL.map((s) => [s, 0]));
  const stageDays = {};
  const hireDays = [];
  const firstResponseDays = [];
  for (const a of apps) {
    const seen = new Set(['SUBMITTED']);
    let clock = new Date(a.submittedAt || a.createdAt);
    for (const h of a.statusHistory) {
      seen.add(h.newStatus);
      const spent = (new Date(h.changedAt) - clock) / DAY;
      if (spent >= 0) (stageDays[h.previousStatus] ||= []).push(spent);
      clock = new Date(h.changedAt);
      if (h.newStatus === 'SELECTED' && !a._hired) {
        a._hired = true;
        hireDays.push((new Date(h.changedAt) - new Date(a.submittedAt || a.createdAt)) / DAY);
      }
    }
    if (a.statusHistory[0]) firstResponseDays.push((new Date(a.statusHistory[0].changedAt) - new Date(a.submittedAt || a.createdAt)) / DAY);
    // A status can be reached without a history row (older data): the current status counts too.
    seen.add(a.status);
    if (['SELECTED'].includes(a.status)) { FUNNEL.forEach((s) => seen.add(s)); }
    FUNNEL.forEach((s) => { if (seen.has(s)) reached[s] += 1; });
  }
  const total = apps.length;
  const funnel = FUNNEL.map((stage, i) => ({
    stage, count: reached[stage],
    ofTotal: total ? round1((reached[stage] / total) * 100) : 0,
    ofPrevious: i === 0 ? 100 : (reached[FUNNEL[i - 1]] ? round1((reached[stage] / reached[FUNNEL[i - 1]]) * 100) : 0)
  }));

  // ---- by department ----
  const dept = new Map();
  for (const a of apps) {
    const key = a.job.department || 'Unspecified';
    const row = dept.get(key) || { department: key, applications: 0, shortlisted: 0, interviewed: 0, selected: 0 };
    row.applications += 1;
    if (['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED'].includes(a.status)) row.shortlisted += 1;
    if (['INTERVIEW_SCHEDULED', 'SELECTED'].includes(a.status)) row.interviewed += 1;
    if (a.status === 'SELECTED') row.selected += 1;
    dept.set(key, row);
  }

  // ---- by category ----
  const cat = Object.fromEntries([...CATEGORIES, 'PwD', 'Not disclosed'].map((c) => [c, { category: c, applications: 0, shortlisted: 0, selected: 0 }]));
  for (const a of apps) {
    const p = parse(a.personalInfo);
    const key = CATEGORIES.includes(p.category) ? p.category : 'Not disclosed';
    const bump = (row) => {
      row.applications += 1;
      if (['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED'].includes(a.status)) row.shortlisted += 1;
      if (a.status === 'SELECTED') row.selected += 1;
    };
    bump(cat[key]);
    if (p.pwd === 'Yes') bump(cat.PwD);
  }

  // ---- per month ----
  const months = new Map();
  for (const a of apps) {
    const d = new Date(a.submittedAt || a.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.set(key, (months.get(key) || 0) + 1);
  }

  return {
    totals: { applications: total, selected: apps.filter((a) => a.status === 'SELECTED').length, active: apps.filter((a) => ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'WAITLISTED'].includes(a.status)).length },
    funnel,
    timeInStage: Object.entries(stageDays).map(([stage, days]) => ({ stage, averageDays: avg(days), medianDays: median(days), samples: days.length })),
    timeToHire: { averageDays: avg(hireDays), medianDays: median(hireDays), hires: hireDays.length },
    firstResponseDays: { averageDays: avg(firstResponseDays), medianDays: median(firstResponseDays) },
    byDepartment: [...dept.values()].sort((a, b) => b.applications - a.applications),
    byCategory: Object.values(cat),
    byMonth: [...months.entries()].sort().map(([month, count]) => ({ month, count }))
  };
}

/** Posts against selections by reservation category, per vacancy. */
async function reservationRoster() {
  const jobs = await prisma.job.findMany({
    where: { postsByCategory: { not: null } },
    select: {
      id: true, vacancyNumber: true, position: true, department: true, numPositions: true, postsByCategory: true,
      applications: { where: { status: { in: ['SELECTED'] } }, select: { personalInfo: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  return jobs.map((j) => {
    const posts = parse(j.postsByCategory);
    const filled = Object.fromEntries(Object.keys(posts).map((c) => [c, 0]));
    let pwd = 0;
    for (const a of j.applications) {
      const p = parse(a.personalInfo);
      if (filled[p.category] !== undefined) filled[p.category] += 1;
      else filled.UR = (filled.UR || 0) + 1;
      if (p.pwd === 'Yes') pwd += 1;
    }
    return {
      jobId: j.id, vacancyNumber: j.vacancyNumber, position: j.position, department: j.department, numPositions: j.numPositions,
      categories: Object.keys(posts).map((c) => ({ category: c, posts: posts[c], filled: filled[c] || 0, vacant: Math.max(posts[c] - (filled[c] || 0), 0), over: (filled[c] || 0) > posts[c] }))
    };
  });
}

/** Headline numbers for the dashboard: whole-database counts, not a page of results. */
async function dashboardSummary() {
  const [jobsByStatus, appsByStatus, pendingApproval, offersByStatus, upcoming] = await Promise.all([
    prisma.job.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.application.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.job.count({ where: { status: 'PENDING_APPROVAL' } }),
    prisma.offer.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.interview.count({ where: { status: { in: ['SCHEDULED', 'RESCHEDULED'] }, date: { gte: new Date(Date.now() - DAY) } } })
  ]);
  const map = (rows) => Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  return { jobs: map(jobsByStatus), applications: map(appsByStatus), offers: map(offersByStatus), pendingApproval, upcomingInterviews: upcoming };
}

module.exports = { buildAnalytics, reservationRoster, dashboardSummary };

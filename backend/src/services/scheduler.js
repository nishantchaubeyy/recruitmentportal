const prisma = require('./prisma');
const { buildAnalytics, dashboardSummary, reservationRoster } = require('./analytics');
const { sendEmail } = require('./emailService');
const { wrap, escapeHtml } = require('./emailTemplates');
const { logAuditAction } = require('./auditService');

const STAGE_LABEL = { SUBMITTED: 'Submitted', UNDER_REVIEW: 'Under review', SHORTLISTED: 'Shortlisted', INTERVIEW_SCHEDULED: 'Interview', SELECTED: 'Selected' };

/** Plain HTML summary e-mailed to the Registrar / Dean. */
async function buildReportEmail(name) {
  const [a, s, roster] = await Promise.all([buildAnalytics({}), dashboardSummary(), reservationRoster()]);
  const th = 'text-align:left;padding:6px 10px;background:#f1f5f9;font-size:12px';
  const td = 'padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:13px';
  const open = Object.entries(s.jobs).filter(([k]) => k === 'PUBLISHED').reduce((n, [, v]) => n + v, 0);
  const html = wrap(name, `
    <h2 style="margin:0 0 4px;color:#721b28">${escapeHtml(name)}</h2>
    <p style="color:#64748b;margin:0 0 16px">${new Date().toLocaleDateString('en-IN', { dateStyle: 'full' })}</p>
    <p><b>${open}</b> vacancies open &middot; <b>${s.pendingApproval}</b> awaiting approval &middot; <b>${a.totals.applications}</b> applications &middot; <b>${a.totals.active}</b> in progress &middot; <b>${a.totals.selected}</b> selected &middot; <b>${s.upcomingInterviews}</b> interviews coming up</p>
    <h3 style="margin:18px 0 6px">Recruitment funnel</h3>
    <table style="border-collapse:collapse;width:100%"><tr><th style="${th}">Stage</th><th style="${th}">Candidates</th><th style="${th}">% of all</th></tr>
    ${a.funnel.map((f) => `<tr><td style="${td}">${STAGE_LABEL[f.stage]}</td><td style="${td}">${f.count}</td><td style="${td}">${f.ofTotal}%</td></tr>`).join('')}</table>
    <p style="margin-top:12px">Average time to hire: <b>${a.timeToHire.averageDays ?? 'n/a'}</b> days (${a.timeToHire.hires} hire${a.timeToHire.hires === 1 ? '' : 's'}).</p>
    <h3 style="margin:18px 0 6px">Busiest departments</h3>
    <table style="border-collapse:collapse;width:100%"><tr><th style="${th}">Department</th><th style="${th}">Applications</th><th style="${th}">Selected</th></tr>
    ${a.byDepartment.slice(0, 8).map((d) => `<tr><td style="${td}">${escapeHtml(d.department)}</td><td style="${td}">${d.applications}</td><td style="${td}">${d.selected}</td></tr>`).join('')}</table>
    ${roster.length ? `<h3 style="margin:18px 0 6px">Reservation roster</h3><table style="border-collapse:collapse;width:100%"><tr><th style="${th}">Vacancy</th><th style="${th}">Posts &rarr; filled by category</th></tr>
    ${roster.slice(0, 10).map((r) => `<tr><td style="${td}">${escapeHtml(r.position)}</td><td style="${td}">${r.categories.filter((c) => c.posts > 0).map((c) => `${c.category} ${c.filled}/${c.posts}`).join(' &middot; ')}</td></tr>`).join('')}</table>` : ''}`);
  const text = `${name}\nVacancies open: ${open}. Applications: ${a.totals.applications}. In progress: ${a.totals.active}. Selected: ${a.totals.selected}.`;
  return { subject: `${name}: ${new Date().toLocaleDateString('en-IN')}`, html, text };
}

/** Is this schedule due now? Runs once per period, at its hour (server time). */
function isDue(s, now = new Date()) {
  if (!s.active) return false;
  if (now.getHours() < s.hour) return false;
  if (s.frequency === 'WEEKLY' && now.getDay() !== s.dayOfWeek) return false;
  if (s.frequency === 'MONTHLY' && now.getDate() !== s.dayOfMonth) return false;
  if (!s.lastRunAt) return true;
  const last = new Date(s.lastRunAt);
  return last.toDateString() !== now.toDateString();
}

async function runSchedule(schedule, { actor } = {}) {
  const recipients = schedule.recipients.split(',').map((e) => e.trim()).filter(Boolean);
  const mail = await buildReportEmail(schedule.name);
  let sent = 0;
  let lastError = null;
  for (const to of recipients) {
    const r = await sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text, meta: { kind: 'SCHEDULED_REPORT', entityType: 'ReportSchedule', entityId: schedule.id } });
    if (r.success) sent += 1; else lastError = r.skipped ? 'E-mail is not configured' : r.error;
  }
  const lastStatus = sent === recipients.length ? `Sent to ${sent}` : `Sent to ${sent} of ${recipients.length}${lastError ? `: ${lastError}` : ''}`;
  await prisma.reportSchedule.update({ where: { id: schedule.id }, data: { lastRunAt: new Date(), lastStatus } });
  await logAuditAction({ action: 'SCHEDULED_REPORT_SENT', actor: actor || { email: 'system' }, targetType: 'ReportSchedule', targetId: schedule.id, summary: `${schedule.name}: ${lastStatus}`, details: { recipients: recipients.length, sent } });
  return { sent, total: recipients.length, lastStatus };
}

async function runDueSchedules(now = new Date()) {
  const all = await prisma.reportSchedule.findMany({ where: { active: true } });
  let ran = 0;
  for (const s of all) {
    if (isDue(s, now)) { await runSchedule(s); ran += 1; }
  }
  return ran;
}

let started = false;
/** Background jobs: auto-close vacancies, send due reports, ship the audit log. Safe to call more than once. */
function startScheduler() {
  if (started || process.env.NODE_ENV === 'test' || process.env.VERCEL) return;
  started = true;
  const { closeExpiredVacancies } = require('../controllers/jobController');
  const { shipNewRecords } = require('./auditShipper');
  const safely = (label, fn) => async () => { try { await fn(); } catch (e) { console.warn(`[Scheduler] ${label} failed:`, e.message); } };

  const jobs = [
    [safely('vacancy auto-close', closeExpiredVacancies), 15 * 60 * 1000],
    [safely('scheduled reports', runDueSchedules), 10 * 60 * 1000],
    [safely('audit shipping', shipNewRecords), 5 * 60 * 1000]
  ];
  for (const [fn, every] of jobs) {
    setTimeout(fn, 20 * 1000).unref();
    setInterval(fn, every).unref();
  }
  console.log('[Scheduler] Started: vacancy auto-close, scheduled reports, audit shipping.');
}

module.exports = { startScheduler, runSchedule, runDueSchedules, isDue, buildReportEmail };

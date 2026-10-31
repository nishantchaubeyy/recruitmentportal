const prisma = require('../services/prisma');
const { APPLICATION_STATUS, REPORT_BUCKETS } = require('../constants/statuses');
const { buildAnalytics, reservationRoster, dashboardSummary } = require('../services/analytics');
const { runSchedule, buildReportEmail } = require('../services/scheduler');
const { logAuditAction } = require('../services/auditService');
const { cleanString, isEmail } = require('../utils/validate');

/**
 * Generates job-wise recruitment reports for Admins.
 * Returns counts for total submitted applications, under review, shortlisted, and rejected.
 */
async function getRecruitmentReport(req, res) {
  try {
    const jobs = await prisma.job.findMany({
      include: { applications: { where: { status: { not: APPLICATION_STATUS.DRAFT } } } },
      orderBy: { createdAt: 'desc' }
    });

    const reportData = jobs.map((job) => {
      const apps = job.applications;
      return {
        jobId: job.id,
        position: job.position,
        type: job.type,
        department: job.department,
        postedDate: job.createdAt,
        totalApplications: apps.length,
        shortlisted: apps.filter((a) => REPORT_BUCKETS.shortlisted.includes(a.status)).length,
        rejected: apps.filter((a) => REPORT_BUCKETS.rejected.includes(a.status)).length,
        underReview: apps.filter((a) => REPORT_BUCKETS.underReview.includes(a.status)).length
      };
    });

    return res.json(reportData);
  } catch (error) {
    console.error('Generate report error:', error);
    return res.status(500).json({ error: 'Failed to generate recruitment report.' });
  }
}

/** GET /reports/analytics?from=&to=&type=&department= */
async function getAnalytics(req, res) {
  try {
    const type = ['TEACHING', 'NON_TEACHING', 'CUSTOM'].includes(req.query.type) ? req.query.type : undefined;
    const valid = (d) => (d && !Number.isNaN(new Date(d).getTime()) ? d : undefined);
    return res.json(await buildAnalytics({ type, department: cleanString(req.query.department, 200) || undefined, from: valid(req.query.from), to: valid(req.query.to) }));
  } catch (error) {
    console.error('Analytics error:', error);
    return res.status(500).json({ error: 'Failed to build analytics.' });
  }
}

/** GET /reports/reservations */
async function getReservations(req, res) {
  try {
    return res.json(await reservationRoster());
  } catch (error) {
    return res.status(500).json({ error: 'Failed to build the reservation roster.' });
  }
}

/** GET /reports/summary - dashboard counters over the whole database. */
async function getSummary(req, res) {
  try {
    return res.json(await dashboardSummary());
  } catch (error) {
    return res.status(500).json({ error: 'Failed to build the summary.' });
  }
}

// ---- scheduled reports ----

function parseSchedule(body) {
  const name = cleanString(body?.name, 120);
  const recipients = [...new Set(String(body?.recipients || '').split(/[,\s;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!name) return { error: 'Give the report a name.' };
  if (recipients.length === 0) return { error: 'Add at least one recipient e-mail.' };
  if (recipients.length > 20) return { error: 'At most 20 recipients.' };
  const bad = recipients.find((e) => !isEmail(e));
  if (bad) return { error: `"${bad}" is not a valid e-mail address.` };
  const frequency = body?.frequency === 'MONTHLY' ? 'MONTHLY' : 'WEEKLY';
  const int = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isInteger(n) && n >= lo && n <= hi ? n : d; };
  return { data: { name, recipients: recipients.join(', '), frequency, dayOfWeek: int(body?.dayOfWeek, 0, 6, 1), dayOfMonth: int(body?.dayOfMonth, 1, 28, 1), hour: int(body?.hour, 0, 23, 8), active: body?.active !== false } };
}

async function listSchedules(req, res) {
  try {
    return res.json(await prisma.reportSchedule.findMany({ orderBy: { createdAt: 'desc' } }));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load schedules.' });
  }
}

async function createSchedule(req, res) {
  const parsed = parseSchedule(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const row = await prisma.reportSchedule.create({ data: { ...parsed.data, createdById: req.user.id } });
    await logAuditAction({ action: 'REPORT_SCHEDULE_CREATED', userId: req.user.id, targetType: 'ReportSchedule', targetId: row.id, details: { name: row.name, recipients: row.recipients }, req });
    return res.status(201).json(row);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save the schedule.' });
  }
}

async function updateSchedule(req, res) {
  const parsed = parseSchedule(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const row = await prisma.reportSchedule.update({ where: { id: req.params.id }, data: parsed.data });
    await logAuditAction({ action: 'REPORT_SCHEDULE_UPDATED', userId: req.user.id, targetType: 'ReportSchedule', targetId: row.id, req });
    return res.json(row);
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Schedule not found.' });
    return res.status(500).json({ error: 'Failed to save the schedule.' });
  }
}

async function deleteSchedule(req, res) {
  try {
    await prisma.reportSchedule.delete({ where: { id: req.params.id } });
    await logAuditAction({ action: 'REPORT_SCHEDULE_DELETED', userId: req.user.id, targetType: 'ReportSchedule', targetId: req.params.id, req });
    return res.json({ message: 'Schedule deleted.' });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Schedule not found.' });
    return res.status(500).json({ error: 'Failed to delete the schedule.' });
  }
}

/** POST /reports/schedules/:id/run - send it now. */
async function runScheduleNow(req, res) {
  try {
    const schedule = await prisma.reportSchedule.findUnique({ where: { id: req.params.id } });
    if (!schedule) return res.status(404).json({ error: 'Schedule not found.' });
    const result = await runSchedule(schedule, { actor: { id: req.user.id, email: req.user.email, role: req.user.role } });
    return res.json({ message: result.lastStatus, ...result });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to send the report.' });
  }
}

/** GET /reports/preview - what the e-mailed report looks like. */
async function previewReport(req, res) {
  try {
    const mail = await buildReportEmail('Recruitment summary');
    return res.json({ subject: mail.subject, html: mail.html });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to build the preview.' });
  }
}

module.exports = {
  getRecruitmentReport, getAnalytics, getReservations, getSummary,
  listSchedules, createSchedule, updateSchedule, deleteSchedule, runScheduleNow, previewReport
};

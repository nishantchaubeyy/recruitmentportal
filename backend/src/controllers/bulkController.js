const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { notifyStatusChange } = require('../services/notificationService');
const { sendEmail } = require('../services/emailService');
const { renderTemplate, fill, bodyToHtml, wrap, escapeHtml } = require('../services/emailTemplates');
const { hasPermission } = require('../constants/permissions');
const {
  APPLICATION_STATUS_VALUES, STATUS_TRANSITIONS, STATUS_LABELS, DECISION_STATUSES
} = require('../constants/statuses');
const { cleanString } = require('../utils/validate');
const { notifyStaff } = require('../services/staffNotify');

const MAX_BULK = 100;

function pickIds(body) {
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter((i) => typeof i === 'string'))] : [];
  if (ids.length === 0) return { error: 'Select at least one application.' };
  if (ids.length > MAX_BULK) return { error: `You can act on at most ${MAX_BULK} applications at once.` };
  return { ids };
}

/**
 * POST /applications/bulk/status { ids[], status, comment? }
 * Each application goes through the same rules as a single change (legal transition, role limits, history,
 * candidate notification). The reply says, per application, what happened - one failure never blocks the rest.
 */
async function bulkStatus(req, res) {
  const { ids, error } = pickIds(req.body);
  if (error) return res.status(400).json({ error });
  const { status } = req.body;
  const comment = cleanString(req.body.comment, 1000);
  if (!APPLICATION_STATUS_VALUES.includes(status)) return res.status(400).json({ error: 'A valid status is required.' });
  if (DECISION_STATUSES.includes(status) && !hasPermission(req.user.role, 'applications.decide')) {
    return res.status(403).json({ error: 'Only an HR administrator can record a final selection.' });
  }

  const results = [];
  for (const id of ids) {
    try {
      const application = await prisma.application.findUnique({ where: { id }, include: { applicant: true, job: true } });
      if (!application) { results.push({ id, ok: false, error: 'Not found' }); continue; }
      const previousStatus = application.status;
      if (previousStatus === status) { results.push({ id, number: application.applicationNumber, ok: false, error: 'Already in that stage' }); continue; }
      if (!(STATUS_TRANSITIONS[previousStatus] || []).includes(status)) {
        results.push({ id, number: application.applicationNumber, ok: false, error: `Cannot move from ${STATUS_LABELS[previousStatus] || previousStatus} to ${STATUS_LABELS[status] || status}` });
        continue;
      }
      const moved = await prisma.$transaction(async (tx) => {
        const claimed = await tx.application.updateMany({ where: { id, status: previousStatus }, data: { status } });
        if (claimed.count !== 1) return false;
        await tx.applicationStatusHistory.create({
          data: { applicationId: id, previousStatus, newStatus: status, changedByUserId: req.user.id, comment: comment || `Bulk update from "${previousStatus}" to "${status}".` }
        });
        return true;
      });
      if (!moved) { results.push({ id, number: application.applicationNumber, ok: false, error: 'Changed by someone else' }); continue; }
      const notification = await notifyStatusChange({ userId: application.applicant.userId, application, newStatus: status, previousStatus, comment, req });
      await logAuditAction({
        action: 'APPLICATION_STATUS_UPDATED', userId: req.user.id, targetType: 'Application', targetId: id,
        summary: `Bulk: moved ${application.applicationNumber} from ${STATUS_LABELS[previousStatus] || previousStatus} to ${STATUS_LABELS[status] || status}`,
        oldValue: { status: previousStatus }, details: { status, comment: comment || null, bulk: true, emailStatus: notification?.email?.status || null }, req
      });
      if (status === 'SELECTED') notifyStaff({ permissions: 'offers.manage', content: `${application.applicant?.name || 'A candidate'} was selected for "${application.job?.position}". Issue the offer.`, type: 'OFFER', link: '/admin/offers', exceptUserId: req.user.id });
      results.push({ id, number: application.applicationNumber, ok: true, email: notification?.email?.status });
    } catch (err) {
      console.error('Bulk status error:', err);
      results.push({ id, ok: false, error: 'Unexpected error' });
    }
  }
  const done = results.filter((r) => r.ok).length;
  return res.json({ message: `${done} of ${ids.length} application(s) moved to ${STATUS_LABELS[status] || status}.`, done, failed: ids.length - done, results });
}

/**
 * POST /applications/bulk/email { ids[], subject, message }
 * {{name}}, {{position}} and {{applicationNumber}} are filled in per candidate.
 */
async function bulkEmail(req, res) {
  const { ids, error } = pickIds(req.body);
  if (error) return res.status(400).json({ error });
  const subject = cleanString(req.body.subject, 200);
  const message = cleanString(req.body.message, 5000);
  if (!subject || !message) return res.status(400).json({ error: 'A subject and a message are required.' });

  const apps = await prisma.application.findMany({
    where: { id: { in: ids } },
    select: { id: true, applicationNumber: true, applicant: { select: { name: true, user: { select: { email: true } } } }, job: { select: { position: true } } }
  });

  const results = [];
  for (const a of apps) {
    const to = a.applicant?.user?.email;
    if (!to) { results.push({ id: a.id, number: a.applicationNumber, ok: false, error: 'No e-mail on file' }); continue; }
    const vars = { name: a.applicant.name, position: a.job?.position, applicationNumber: a.applicationNumber };
    const html = wrap(subject, bodyToHtml(fill(message, vars, { html: true })));
    const sent = await sendEmail({
      to, subject: fill(subject, vars), html, text: fill(message, vars),
      meta: { kind: 'BULK_MESSAGE', entityType: 'Application', entityId: a.id }
    });
    results.push({ id: a.id, number: a.applicationNumber, ok: Boolean(sent.success), error: sent.success ? undefined : (sent.skipped ? 'E-mail is not configured' : sent.error) });
  }
  const done = results.filter((r) => r.ok).length;
  await logAuditAction({ action: 'BULK_EMAIL_SENT', userId: req.user.id, targetType: 'Application', targetId: 'bulk', summary: `E-mailed ${done} of ${apps.length} candidates: "${subject}"`, details: { subject, requested: ids.length, sent: done }, severity: 'INFO', req });
  return res.json({ message: `${done} of ${ids.length} e-mail(s) sent.`, done, failed: ids.length - done, results });
}

module.exports = { bulkStatus, bulkEmail };

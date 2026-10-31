const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { sendEmail, getEmailProviderStatus } = require('../services/emailService');
const { TEMPLATES, renderTemplate } = require('../services/emailTemplates');
const { cleanString } = require('../utils/validate');

const SAMPLE = {
  name: 'Dr. Anita Sharma', applicationNumber: 'DYPIU-2026-000123', position: 'Assistant Professor', department: 'School of Computer Science',
  status: 'Shortlisted', nextStep: 'Please watch your e-mail for interview details.', comment: 'Strong research profile.',
  designation: 'Assistant Professor', joiningDate: '1 January 2027', respondBy: '15 December 2026', portalLink: 'https://intranet.dypiu.ac.in/recruitment', deadline: '30 November 2026', link: 'https://intranet.dypiu.ac.in/recruitment'
};

/** GET /admin/email-templates */
async function listTemplates(req, res) {
  try {
    const saved = await prisma.emailTemplate.findMany();
    const byKey = Object.fromEntries(saved.map((t) => [t.key, t]));
    return res.json({
      provider: getEmailProviderStatus(),
      templates: Object.entries(TEMPLATES).map(([key, t]) => ({
        key, label: t.label, description: t.description, vars: t.vars,
        defaultSubject: t.subject, defaultBody: t.body,
        subject: byKey[key]?.subject || t.subject, body: byKey[key]?.body || t.body,
        customised: Boolean(byKey[key]), updatedAt: byKey[key]?.updatedAt || null
      }))
    });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load templates.' });
  }
}

/** PUT /admin/email-templates/:key { subject, body } */
async function saveTemplate(req, res) {
  const { key } = req.params;
  if (!TEMPLATES[key]) return res.status(404).json({ error: 'Unknown template.' });
  const subject = cleanString(req.body?.subject, 250);
  const body = cleanString(req.body?.body, 8000);
  if (!subject || !body) return res.status(400).json({ error: 'A subject and a message are required.' });
  const unknown = [...new Set([...subject.matchAll(/\{\{\s*(\w+)\s*\}\}/g), ...body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].filter((v) => !TEMPLATES[key].vars.includes(v));
  if (unknown.length) return res.status(400).json({ error: `Unknown placeholder(s): ${unknown.map((u) => `{{${u}}}`).join(', ')}. You can use: ${TEMPLATES[key].vars.map((v) => `{{${v}}}`).join(', ')}.` });
  try {
    const row = await prisma.emailTemplate.upsert({ where: { key }, update: { subject, body, updatedById: req.user.id }, create: { key, subject, body, updatedById: req.user.id } });
    await logAuditAction({ action: 'EMAIL_TEMPLATE_UPDATED', userId: req.user.id, targetType: 'EmailTemplate', targetId: key, details: { subject }, req });
    return res.json({ message: 'Template saved. It is used from now on.', template: row });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save the template.' });
  }
}

/** DELETE /admin/email-templates/:key - back to the built-in wording. */
async function resetTemplate(req, res) {
  try {
    await prisma.emailTemplate.deleteMany({ where: { key: req.params.key } });
    await logAuditAction({ action: 'EMAIL_TEMPLATE_RESET', userId: req.user.id, targetType: 'EmailTemplate', targetId: req.params.key, req });
    return res.json({ message: 'Reset to the built-in wording.' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to reset the template.' });
  }
}

/** POST /admin/email-templates/:key/test { subject?, body? } - sends a sample (with the edit in progress) to the signed-in user. */
async function testTemplate(req, res) {
  const key = req.params.key;
  if (!TEMPLATES[key]) return res.status(404).json({ error: 'Unknown template.' });
  try {
    const status = getEmailProviderStatus();
    if (status && status.configured === false) return res.status(409).json({ error: 'No e-mail provider is configured on this server, so nothing can be sent.' });
    const { fill, bodyToHtml, wrap, escapeHtml } = require('../services/emailTemplates');
    let mail;
    if (req.body?.subject && req.body?.body) {
      mail = { subject: fill(cleanString(req.body.subject, 250), SAMPLE), text: fill(cleanString(req.body.body, 8000), SAMPLE), html: wrap('', bodyToHtml(fill(cleanString(req.body.body, 8000), SAMPLE, { html: true }))) };
    } else {
      mail = await renderTemplate(key, SAMPLE);
    }
    const result = await sendEmail({ to: req.user.email, subject: `[TEST] ${mail.subject}`, html: mail.html, text: mail.text, meta: { kind: 'TEMPLATE_TEST', entityType: 'EmailTemplate', entityId: key } });
    if (!result.success) return res.status(502).json({ error: result.error || 'The e-mail could not be sent.' });
    return res.json({ message: `A test e-mail was sent to ${req.user.email}.` });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to send the test.' });
  }
}

module.exports = { listTemplates, saveTemplate, resetTemplate, testTemplate };

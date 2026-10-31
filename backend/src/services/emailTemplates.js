const prisma = require('./prisma');

/**
 * Editable e-mail wording. Templates use {{placeholders}}. The built-in text below is what is sent until HR saves
 * a version of their own (stored in EmailTemplate); "reset" simply deletes that row.
 */
const TEMPLATES = {
  APPLICATION_STATUS: {
    label: 'Application status update',
    description: 'Sent to a candidate whenever HR moves their application to a new stage.',
    vars: ['name', 'applicationNumber', 'position', 'status', 'nextStep', 'comment'],
    subject: 'Your application {{applicationNumber}} is now: {{status}}',
    body: 'Dear {{name}},\n\nYour application {{applicationNumber}} for {{position}} at D Y Patil International University is now: {{status}}.\n\n{{nextStep}}\n\n{{comment}}\n\nRegards,\nRecruitment Cell, DYPIU'
  },
  OFFER_ISSUED: {
    label: 'Offer of appointment',
    description: 'Sent when HR issues an offer to a selected candidate. The offer letter PDF is attached.',
    vars: ['name', 'position', 'designation', 'joiningDate', 'respondBy', 'portalLink'],
    subject: 'Offer of appointment: {{designation}}, D Y Patil International University',
    body: 'Dear {{name}},\n\nCongratulations. We are pleased to offer you the position of {{designation}} at D Y Patil International University.\n\nProposed joining date: {{joiningDate}}\nPlease respond by: {{respondBy}}\n\nYour offer letter is attached. Please sign in to accept or decline: {{portalLink}}\n\nRegards,\nRecruitment Cell, DYPIU'
  },
  OFFER_ACCEPTED: {
    label: 'Offer accepted (joining details)',
    description: 'Sent after a candidate accepts, confirming the next steps.',
    vars: ['name', 'designation', 'joiningDate'],
    subject: 'Thank you for accepting: {{designation}}',
    body: 'Dear {{name}},\n\nThank you for accepting the offer of {{designation}}. We look forward to welcoming you on {{joiningDate}}.\n\nThe HR office will contact you about the joining formalities and documents to bring.\n\nRegards,\nRecruitment Cell, DYPIU'
  },
  TALENT_INVITE: {
    label: 'Talent pool invitation',
    description: 'Invites a past candidate to apply for a new vacancy.',
    vars: ['name', 'position', 'department', 'deadline', 'link'],
    subject: 'A new opening at DYPIU that may suit you: {{position}}',
    body: 'Dear {{name}},\n\nThank you for your earlier interest in D Y Patil International University. A new vacancy has opened that matches your profile:\n\n{{position}}, {{department}}\nLast date to apply: {{deadline}}\n\nApply here: {{link}}\n\nRegards,\nRecruitment Cell, DYPIU'
  },
  BULK_MESSAGE: {
    label: 'Bulk message to candidates',
    description: 'The starting text when HR e-mails several candidates at once. It can be edited per send.',
    vars: ['name', 'applicationNumber', 'position'],
    subject: 'Regarding your application {{applicationNumber}}',
    body: 'Dear {{name}},\n\nThis is regarding your application {{applicationNumber}} for {{position}}.\n\n\n\nRegards,\nRecruitment Cell, DYPIU'
  }
};

const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Replace {{vars}}. Unknown placeholders become empty, so a typo never leaks "{{x}}" to a candidate. */
function fill(text, vars, { html = false } = {}) {
  return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
    const value = vars[key] === undefined || vars[key] === null ? '' : String(vars[key]);
    return html ? escapeHtml(value) : value;
  });
}

function bodyToHtml(text) {
  return text
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p style="margin:0 0 14px;line-height:1.6">${para.replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

/** Links become clickable after escaping. */
const linkify = (html) => html.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#721b28">$1</a>');

function wrap(subject, innerHtml) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:640px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
  <div style="background:#721b28;color:#fff;padding:16px 22px;font-weight:bold;font-size:15px">D Y Patil International University</div>
  <div style="padding:24px 22px;font-size:14px">${innerHtml}</div>
  <div style="background:#f8fafc;padding:12px 22px;font-size:12px;color:#64748b">Recruitment Cell, DYPIU, Akurdi, Pune &middot; <a href="https://www.dypiu.ac.in" style="color:#721b28">www.dypiu.ac.in</a></div>
</div>`;
}

async function loadOverride(key) {
  try {
    return await prisma.emailTemplate.findUnique({ where: { key } });
  } catch {
    return null;
  }
}

/** subject/html/text for a template key, using HR's saved wording when there is one. */
async function renderTemplate(key, vars = {}) {
  const base = TEMPLATES[key];
  if (!base) throw new Error(`Unknown e-mail template: ${key}`);
  const saved = await loadOverride(key);
  const subjectTpl = saved?.subject || base.subject;
  const bodyTpl = saved?.body || base.body;
  const text = fill(bodyTpl, vars);
  const html = wrap(subjectTpl, linkify(bodyToHtml(fill(bodyTpl, vars, { html: true }))));
  return { subject: fill(subjectTpl, vars), html, text, customised: Boolean(saved) };
}

/** Only when HR has customised the template; otherwise null so callers keep their richer built-in layout. */
async function renderOverride(key, vars = {}) {
  const saved = await loadOverride(key);
  return saved ? renderTemplate(key, vars) : null;
}

module.exports = { TEMPLATES, fill, renderTemplate, renderOverride, escapeHtml, bodyToHtml, wrap };

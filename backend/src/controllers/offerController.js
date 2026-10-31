const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { sendEmail } = require('../services/emailService');
const { renderTemplate } = require('../services/emailTemplates');
const { generateOfferLetterPdf } = require('../services/offerLetter');
const { notifyStaff, notifyUser } = require('../services/staffNotify');
const { cleanString, parseDate } = require('../utils/validate');

const DEFAULT_CHECKLIST = [
  'Offer accepted in writing',
  'Original certificates verified',
  'Experience / relieving letters received',
  'Police verification submitted',
  'Medical fitness certificate',
  'Bank and PAN details collected',
  'ID card and e-mail account created',
  'Joining report signed'
].map((label, i) => ({ key: `c${i + 1}`, label, done: false, doneAt: null }));

const parse = (raw, fallback) => { try { return JSON.parse(raw); } catch { return fallback; } };
const present = (o) => ({ ...o, checklist: parse(o.checklist, []) });

const include = {
  application: {
    select: {
      id: true, applicationNumber: true, status: true,
      applicant: { select: { id: true, name: true, user: { select: { id: true, email: true } } } },
      job: { select: { id: true, position: true, department: true } }
    }
  }
};

const portalLink = () => `${process.env.FRONTEND_URL || 'https://intranet.dypiu.ac.in'}/recruitment/applicant/dashboard`;

async function sendOfferEmail(offer, app) {
  const to = app.applicant?.user?.email;
  if (!to) return { success: false, error: 'No e-mail on file.' };
  const vars = {
    name: app.applicant.name, position: app.job.position, designation: offer.designation,
    joiningDate: offer.joiningDate ? new Date(offer.joiningDate).toLocaleDateString('en-IN', { dateStyle: 'long' }) : 'to be confirmed',
    respondBy: offer.respondBy ? new Date(offer.respondBy).toLocaleDateString('en-IN', { dateStyle: 'long' }) : 'at your earliest convenience',
    portalLink: portalLink()
  };
  const mail = await renderTemplate('OFFER_ISSUED', vars);
  const pdf = await generateOfferLetterPdf({ offer, candidateName: app.applicant.name, applicationNumber: app.applicationNumber, position: app.job.position, department: app.job.department });
  return sendEmail({
    to, subject: mail.subject, html: mail.html, text: mail.text,
    attachments: [{ filename: `Offer-${app.applicationNumber}.pdf`, content: pdf, contentType: 'application/pdf' }],
    meta: { kind: 'OFFER', entityType: 'Application', entityId: app.id }
  });
}

/** GET /admin/offers?status= */
async function listOffers(req, res) {
  try {
    const where = req.query.status ? { status: String(req.query.status) } : {};
    const offers = await prisma.offer.findMany({ where, include, orderBy: { issuedAt: 'desc' }, take: 300 });
    // Selected candidates who have no offer yet - HR's to-do list.
    const awaiting = await prisma.application.findMany({
      where: { status: 'SELECTED', offer: null },
      select: { id: true, applicationNumber: true, applicant: { select: { name: true } }, job: { select: { position: true, department: true } } },
      take: 100
    });
    return res.json({ offers: offers.map(present), awaiting });
  } catch (error) {
    console.error('List offers error:', error);
    return res.status(500).json({ error: 'Failed to load offers.' });
  }
}

/** POST /admin/offers { applicationId, designation, salary?, joiningDate?, respondBy?, terms? } */
async function createOffer(req, res) {
  const b = req.body || {};
  const designation = cleanString(b.designation, 200);
  if (!b.applicationId || !designation) return res.status(400).json({ error: 'An application and a designation are required.' });
  const joiningDate = b.joiningDate ? parseDate(b.joiningDate) : null;
  const respondBy = b.respondBy ? parseDate(b.respondBy) : null;
  if ((b.joiningDate && !joiningDate) || (b.respondBy && !respondBy)) return res.status(400).json({ error: 'Dates are not valid.' });
  if (respondBy && joiningDate && respondBy > joiningDate) return res.status(400).json({ error: 'The reply date must be before the joining date.' });

  try {
    const app = await prisma.application.findUnique({ where: { id: b.applicationId }, include: { applicant: { include: { user: { select: { id: true, email: true } } } }, job: true, offer: true } });
    if (!app) return res.status(404).json({ error: 'Application not found.' });
    if (app.status !== 'SELECTED') return res.status(409).json({ error: 'Offers can only be made to candidates who are Selected.' });
    if (app.offer) return res.status(409).json({ error: 'An offer already exists for this application.' });

    const offer = await prisma.offer.create({
      data: {
        applicationId: app.id, designation, salary: cleanString(b.salary, 300) || null, joiningDate, respondBy,
        terms: cleanString(b.terms, 3000) || null, issuedById: req.user.id, checklist: JSON.stringify(DEFAULT_CHECKLIST)
      }
    });

    const mail = await sendOfferEmail(offer, app);
    await logAuditAction({ action: 'OFFER_ISSUED', userId: req.user.id, targetType: 'Offer', targetId: offer.id, summary: `Offer of ${designation} issued to ${app.applicant.name} (${app.applicationNumber})`, details: { emailed: Boolean(mail.success) }, req });
    notifyUser({ userId: app.applicant.userId, content: `You have received an offer of appointment for ${designation}. Please respond from your dashboard.`, type: 'OFFER', link: '/applicant/dashboard' });
    return res.status(201).json({ message: mail.success ? 'Offer issued and e-mailed with the letter attached.' : 'Offer issued, but the e-mail could not be sent. The candidate can still see it in the portal.', offer: present(offer), emailSent: Boolean(mail.success) });
  } catch (error) {
    console.error('Create offer error:', error);
    return res.status(500).json({ error: 'Failed to issue the offer.' });
  }
}

/** POST /admin/offers/:id/resend */
async function resendOffer(req, res) {
  try {
    const offer = await prisma.offer.findUnique({ where: { id: req.params.id }, include });
    if (!offer) return res.status(404).json({ error: 'Offer not found.' });
    const full = await prisma.application.findUnique({ where: { id: offer.applicationId }, include: { applicant: { include: { user: { select: { email: true } } } }, job: true } });
    const mail = await sendOfferEmail(offer, full);
    return res.json({ message: mail.success ? 'Offer e-mailed again.' : 'The e-mail could not be sent.', emailSent: Boolean(mail.success) });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to resend the offer.' });
  }
}

/** PATCH /admin/offers/:id { action: 'withdraw' | 'joined' | 'checklist', key?, done?, joiningDate? } */
async function updateOffer(req, res) {
  const { action } = req.body || {};
  try {
    const offer = await prisma.offer.findUnique({ where: { id: req.params.id }, include });
    if (!offer) return res.status(404).json({ error: 'Offer not found.' });

    let data = {};
    if (action === 'withdraw') {
      if (['JOINED', 'DECLINED'].includes(offer.status)) return res.status(409).json({ error: `An offer that is ${offer.status.toLowerCase()} cannot be withdrawn.` });
      data = { status: 'WITHDRAWN' };
    } else if (action === 'checklist') {
      const list = parse(offer.checklist, []);
      const item = list.find((c) => c.key === req.body.key);
      if (!item) return res.status(400).json({ error: 'Unknown checklist item.' });
      item.done = Boolean(req.body.done);
      item.doneAt = item.done ? new Date() : null;
      data = { checklist: JSON.stringify(list) };
    } else if (action === 'joined') {
      if (offer.status !== 'ACCEPTED') return res.status(409).json({ error: 'Only an accepted offer can be marked as joined.' });
      data = { status: 'JOINED', joinedAt: parseDate(req.body.joinedAt) || new Date() };
    } else if (action === 'reschedule-joining') {
      const joiningDate = parseDate(req.body.joiningDate);
      if (!joiningDate) return res.status(400).json({ error: 'A valid joining date is required.' });
      data = { joiningDate };
    } else {
      return res.status(400).json({ error: 'Unknown action.' });
    }

    const updated = await prisma.offer.update({ where: { id: offer.id }, data });
    await logAuditAction({ action: `OFFER_${String(action).toUpperCase().replace('-', '_')}`, userId: req.user.id, targetType: 'Offer', targetId: offer.id, details: { key: req.body.key, done: req.body.done }, req });
    return res.json({ message: 'Offer updated.', offer: present(updated) });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update the offer.' });
  }
}

/** GET /admin/offers/:id/letter - the offer letter PDF. */
async function downloadLetter(req, res) {
  try {
    const offer = await prisma.offer.findUnique({ where: { id: req.params.id }, include });
    if (!offer) return res.status(404).json({ error: 'Offer not found.' });
    return sendLetter(res, offer);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to build the letter.' });
  }
}

async function sendLetter(res, offer) {
  const pdf = await generateOfferLetterPdf({ offer, candidateName: offer.application.applicant.name, applicationNumber: offer.application.applicationNumber, position: offer.application.job.position, department: offer.application.job.department });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Offer-${offer.application.applicationNumber}.pdf"`);
  return res.send(pdf);
}

// ---- candidate side ----

/** GET /offers/my */
async function myOffers(req, res) {
  try {
    const offers = await prisma.offer.findMany({
      where: { application: { applicantId: req.user.applicantId || '' }, status: { not: 'WITHDRAWN' } },
      include, orderBy: { issuedAt: 'desc' }
    });
    // The onboarding checklist is HR's working list, not the candidate's.
    return res.json(offers.map((o) => ({ ...o, checklist: undefined })));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load your offers.' });
  }
}

/** POST /offers/:id/respond { response: 'ACCEPTED' | 'DECLINED', reason? } */
async function respond(req, res) {
  const response = req.body?.response;
  const reason = cleanString(req.body?.reason, 500);
  if (!['ACCEPTED', 'DECLINED'].includes(response)) return res.status(400).json({ error: 'Response must be ACCEPTED or DECLINED.' });
  try {
    const offer = await prisma.offer.findUnique({ where: { id: req.params.id }, include });
    if (!offer || offer.application.applicant.id !== req.user.applicantId) return res.status(404).json({ error: 'Offer not found.' });
    if (offer.status !== 'OFFERED') return res.status(409).json({ error: `This offer is already ${offer.status.toLowerCase()}.` });
    if (offer.respondBy && new Date(offer.respondBy).setHours(23, 59, 59, 999) < Date.now()) return res.status(409).json({ error: 'The reply date has passed. Please contact the recruitment cell.' });

    const updated = await prisma.offer.update({ where: { id: offer.id }, data: { status: response, respondedAt: new Date(), declineReason: response === 'DECLINED' ? reason || null : null } });
    await logAuditAction({ action: `OFFER_${response}`, userId: req.user.id, targetType: 'Offer', targetId: offer.id, details: { reason }, req });
    notifyStaff({ permissions: 'offers.manage', content: `${offer.application.applicant.name} ${response === 'ACCEPTED' ? 'accepted' : 'declined'} the offer of ${offer.designation}${reason ? `: ${reason}` : ''}.`, type: 'OFFER', link: '/admin/offers' });

    if (response === 'ACCEPTED' && offer.application.applicant.user?.email) {
      const mail = await renderTemplate('OFFER_ACCEPTED', {
        name: offer.application.applicant.name, designation: offer.designation,
        joiningDate: offer.joiningDate ? new Date(offer.joiningDate).toLocaleDateString('en-IN', { dateStyle: 'long' }) : 'a date to be confirmed'
      });
      sendEmail({ to: offer.application.applicant.user.email, subject: mail.subject, html: mail.html, text: mail.text, meta: { kind: 'OFFER', entityType: 'Application', entityId: offer.application.id } }).catch(() => {});
    }
    return res.json({ message: response === 'ACCEPTED' ? 'Thank you. Your acceptance has been recorded.' : 'Your response has been recorded.', offer: { ...updated, checklist: undefined } });
  } catch (error) {
    console.error('Respond to offer error:', error);
    return res.status(500).json({ error: 'Failed to record your response.' });
  }
}

/** GET /offers/:id/letter - the candidate's own letter. */
async function myLetter(req, res) {
  try {
    const offer = await prisma.offer.findUnique({ where: { id: req.params.id }, include });
    if (!offer || offer.application.applicant.id !== req.user.applicantId || offer.status === 'WITHDRAWN') return res.status(404).json({ error: 'Offer not found.' });
    return sendLetter(res, offer);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to build the letter.' });
  }
}

module.exports = { listOffers, createOffer, resendOffer, updateOffer, downloadLetter, myOffers, respond, myLetter };

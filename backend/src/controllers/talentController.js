const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { sendEmail } = require('../services/emailService');
const { renderTemplate } = require('../services/emailTemplates');
const { cleanString, searchTerm } = require('../utils/validate');

// Candidates who were not hired but are worth keeping: waitlisted, not selected, or whose application was closed.
const POOL_STATUSES = ['WAITLISTED', 'REJECTED', 'CLOSED'];
const parse = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };

/**
 * GET /admin/talent-pool?q=&type=&status=&tag=&page=
 * One row per person (their most recent qualifying application).
 */
async function searchPool(req, res) {
  const term = searchTerm(req.query.q);
  const type = ['TEACHING', 'NON_TEACHING', 'CUSTOM'].includes(req.query.type) ? req.query.type : null;
  const status = POOL_STATUSES.includes(req.query.status) ? req.query.status : null;
  const tag = cleanString(req.query.tag, 40).toLowerCase();
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = 20;

  const where = {
    status: status || { in: POOL_STATUSES },
    ...(type ? { job: { type } } : {}),
    ...(term ? {
      OR: [
        { applicant: { name: { contains: term, mode: 'insensitive' } } },
        { job: { position: { contains: term, mode: 'insensitive' } } },
        { job: { department: { contains: term, mode: 'insensitive' } } },
        { qualifications: { contains: term, mode: 'insensitive' } },
        { skillsCertificates: { contains: term, mode: 'insensitive' } }
      ]
    } : {})
  };

  try {
    const apps = await prisma.application.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 400,
      select: {
        id: true, applicationNumber: true, status: true, updatedAt: true, qualifications: true, experience: true,
        applicantId: true,
        applicant: { select: { id: true, name: true, mobile: true, user: { select: { email: true } } } },
        job: { select: { id: true, position: true, department: true, type: true } }
      }
    });

    const seen = new Set();
    let people = apps.filter((a) => !seen.has(a.applicantId) && seen.add(a.applicantId));
    const notes = await prisma.talentPoolNote.findMany({ where: { applicantId: { in: people.map((p) => p.applicantId) } } });
    const noteOf = Object.fromEntries(notes.map((n) => [n.applicantId, n]));
    // Anyone currently in the running for something else is not "available".
    const active = await prisma.application.findMany({
      where: { applicantId: { in: people.map((p) => p.applicantId) }, status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED'] } },
      select: { applicantId: true }
    });
    const busy = new Set(active.map((a) => a.applicantId));

    people = people.map((a) => ({
      applicantId: a.applicantId, name: a.applicant.name, email: a.applicant.user?.email, mobile: a.applicant.mobile,
      lastPosition: a.job.position, lastDepartment: a.job.department, lastType: a.job.type, lastStatus: a.status, applicationId: a.id,
      applicationNumber: a.applicationNumber, lastActivity: a.updatedAt,
      tags: noteOf[a.applicantId]?.tags || '', note: noteOf[a.applicantId]?.note || '', available: !busy.has(a.applicantId)
    })).filter((p) => !tag || p.tags.toLowerCase().split(',').map((t) => t.trim()).includes(tag));

    return res.json({ total: people.length, page, pageSize: limit, people: people.slice((page - 1) * limit, page * limit) });
  } catch (error) {
    console.error('Talent pool error:', error);
    return res.status(500).json({ error: 'Failed to search the talent pool.' });
  }
}

/** PUT /admin/talent-pool/:applicantId { tags, note } */
async function saveNote(req, res) {
  const tags = cleanString(req.body?.tags, 300).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12).join(', ');
  const note = cleanString(req.body?.note, 2000);
  try {
    const applicant = await prisma.applicant.findUnique({ where: { id: req.params.applicantId }, select: { id: true } });
    if (!applicant) return res.status(404).json({ error: 'Candidate not found.' });
    const saved = await prisma.talentPoolNote.upsert({
      where: { applicantId: applicant.id },
      update: { tags, note, updatedById: req.user.id },
      create: { applicantId: applicant.id, tags, note, updatedById: req.user.id }
    });
    return res.json({ message: 'Saved.', note: saved });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save the note.' });
  }
}

/** GET /admin/talent-pool/matches/:jobId - pool members whose past applications resemble this vacancy. */
async function matchesForVacancy(req, res) {
  try {
    const job = await prisma.job.findUnique({ where: { id: req.params.jobId } });
    if (!job) return res.status(404).json({ error: 'Vacancy not found.' });
    const words = `${job.position} ${job.department}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    const apps = await prisma.application.findMany({
      where: { status: { in: POOL_STATUSES }, jobId: { not: job.id }, applicant: { applications: { none: { jobId: job.id } } } },
      orderBy: { updatedAt: 'desc' }, take: 400,
      select: { applicantId: true, applicant: { select: { name: true, user: { select: { email: true } } } }, job: { select: { position: true, department: true, type: true } } }
    });
    const seen = new Set();
    const matches = [];
    for (const a of apps) {
      if (seen.has(a.applicantId)) continue;
      seen.add(a.applicantId);
      const hay = `${a.job.position} ${a.job.department}`.toLowerCase();
      const hits = words.filter((w) => hay.includes(w)).length;
      const sameType = a.job.type === job.type;
      const score = hits * 2 + (sameType ? 1 : 0);
      if (hits > 0) matches.push({ applicantId: a.applicantId, name: a.applicant.name, email: a.applicant.user?.email, lastPosition: a.job.position, lastDepartment: a.job.department, score });
    }
    matches.sort((x, y) => y.score - x.score);
    return res.json({ vacancy: { id: job.id, position: job.position, department: job.department }, matches: matches.slice(0, 50) });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to find matches.' });
  }
}

/** POST /admin/talent-pool/invite { jobId, applicantIds[] } */
async function invite(req, res) {
  const { jobId } = req.body || {};
  const ids = Array.isArray(req.body?.applicantIds) ? [...new Set(req.body.applicantIds)].slice(0, 100) : [];
  if (!jobId || ids.length === 0) return res.status(400).json({ error: 'Choose a vacancy and at least one candidate.' });
  try {
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    if (!job) return res.status(404).json({ error: 'Vacancy not found.' });
    if (job.status !== 'PUBLISHED') return res.status(409).json({ error: 'Only a published vacancy can be advertised to the pool.' });

    const people = await prisma.applicant.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, user: { select: { email: true } } } });
    const link = `${process.env.FRONTEND_URL || 'https://intranet.dypiu.ac.in'}/recruitment/jobs/${job.id}`;
    let sent = 0;
    const results = [];
    for (const p of people) {
      if (!p.user?.email) { results.push({ id: p.id, ok: false, error: 'No e-mail' }); continue; }
      const mail = await renderTemplate('TALENT_INVITE', {
        name: p.name, position: job.position, department: job.department, link,
        deadline: new Date(job.deadline).toLocaleDateString('en-IN', { dateStyle: 'long' })
      });
      const r = await sendEmail({ to: p.user.email, subject: mail.subject, html: mail.html, text: mail.text, meta: { kind: 'TALENT_INVITE', entityType: 'Job', entityId: job.id } });
      if (r.success) sent++;
      results.push({ id: p.id, ok: Boolean(r.success), error: r.success ? undefined : (r.skipped ? 'E-mail is not configured' : r.error) });
    }
    await logAuditAction({ action: 'TALENT_POOL_INVITED', userId: req.user.id, targetType: 'Job', targetId: job.id, summary: `Invited ${sent} past candidates to apply for ${job.position}`, details: { requested: ids.length, sent }, req });
    return res.json({ message: `${sent} of ${ids.length} invitation(s) sent.`, sent, results });
  } catch (error) {
    console.error('Talent invite error:', error);
    return res.status(500).json({ error: 'Failed to send invitations.' });
  }
}

module.exports = { searchPool, saveNote, matchesForVacancy, invite };

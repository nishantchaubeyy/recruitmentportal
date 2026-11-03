const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { isAdminRole, isPanelistOf } = require('../utils/access');
const { cleanString } = require('../utils/validate');
const { rubricForInterview, weightedScore, parseCriteria } = require('./rubricController');
const { notifyStaff } = require('../services/staffNotify');

const RECOMMENDATIONS = ['RECOMMEND', 'RECOMMEND_WITH_RESERVATION', 'DO_NOT_RECOMMEND'];

/** Validates {criterionKey: whole number 0..max} against the rubric. Returns { scores } or { error }. */
function parseScores(criteria, input) {
  if (!input || typeof input !== 'object') return { error: 'Scores are required.' };
  const scores = {};
  for (const c of criteria) {
    const n = Number(input[c.key]);
    if (input[c.key] === undefined || input[c.key] === '' || !Number.isInteger(n) || n < 0 || n > c.max) {
      return { error: `"${c.label}" must be a whole number between 0 and ${c.max}.` };
    }
    scores[c.key] = n;
  }
  return { scores };
}

// A panelist may correct a submitted score sheet for this long after first submitting it, then it is final.
const EDIT_WINDOW_MS = 2 * 60 * 1000;
const editClosedMessage = 'The 2-minute window for changing this score sheet has closed. Scores are now final.';
const editableUntil = (evaluation) => new Date(new Date(evaluation.createdAt).getTime() + EDIT_WINDOW_MS);

async function loadInterview(id) {
  return prisma.interview.findUnique({
    where: { id },
    select: { id: true, status: true, rubricId: true, jobId: true, job: { select: { type: true } } }
  });
}

/**
 * GET /interviews/:id/rubric - the scoring sheet for this interview (panel members and HR).
 */
async function getRubric(req, res) {
  try {
    const interview = await loadInterview(req.params.id);
    if (!interview) return res.status(404).json({ error: 'Interview not found.' });
    if (!isAdminRole(req.user.role) && !(await isPanelistOf(req.user, interview.id))) return res.status(404).json({ error: 'Interview not found.' });
    return res.json(await rubricForInterview(interview));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load the scoring sheet.' });
  }
}

/**
 * POST /interviews/:id/evaluation - one score sheet per panel member, scored against the interview's rubric.
 */
async function submitEvaluation(req, res) {
  const { id: interviewId } = req.params;
  const body = req.body || {};

  if (!RECOMMENDATIONS.includes(body.recommendation)) {
    return res.status(400).json({ error: `Recommendation must be one of: ${RECOMMENDATIONS.join(', ')}.` });
  }

  try {
    const interview = await loadInterview(interviewId);
    if (!interview) return res.status(404).json({ error: 'Interview not found.' });
    // Only members of the interview panel may score it. Say why, so a wrong sign-in is easy to spot.
    if (!(await isPanelistOf(req.user, interviewId))) {
      return res.status(403).json({ error: `You are not on the panel for this interview. You are signed in as ${req.user.email}; the panel lists the e-mail HR registered for each panelist, and a deactivated or recused panelist cannot score.` });
    }
    if (interview.status === 'CANCELLED') {
      return res.status(409).json({ error: 'This interview was cancelled and cannot be evaluated.' });
    }

    const rubric = await rubricForInterview(interview);
    if (!rubric) return res.status(409).json({ error: 'No scoring sheet is configured. Ask HR to set one up.' });

    const parsed = parseScores(rubric.criteria, body.scores);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const data = {
      rubricId: rubric.id,
      scores: JSON.stringify(parsed.scores),
      totalScore: weightedScore(rubric.criteria, parsed.scores),
      recommendation: body.recommendation,
      remarks: cleanString(body.remarks, 3000)
    };

    const earlier = await prisma.evaluation.findUnique({ where: { interviewId_evaluatorId: { interviewId, evaluatorId: req.user.id } } });
    if (earlier && Date.now() > editableUntil(earlier).getTime()) return res.status(403).json({ error: editClosedMessage });

    const evaluation = await prisma.evaluation.upsert({
      where: { interviewId_evaluatorId: { interviewId, evaluatorId: req.user.id } },
      update: data,
      create: { interviewId, evaluatorId: req.user.id, ...data }
    });

    await logAuditAction({
      action: 'EVALUATION_SUBMITTED',
      userId: req.user.id,
      targetType: 'Evaluation',
      targetId: evaluation.id,
      details: { interviewId, rubric: rubric.name, recommendation: data.recommendation, totalScore: data.totalScore },
      req
    });

    return res.status(201).json({ message: 'Evaluation submitted successfully.', evaluation });
  } catch (error) {
    console.error('Submit evaluation error:', error);
    return res.status(500).json({ error: 'Failed to submit evaluation.' });
  }
}

/**
 * GET /interviews/:id/evaluation - HR sees every sheet; evaluators only their own
 * (independent scoring keeps panelists from anchoring on each other).
 */
async function getEvaluationsByInterview(req, res) {
  const { id: interviewId } = req.params;

  try {
    const where = { interviewId };
    if (!isAdminRole(req.user.role)) {
      if (!(await isPanelistOf(req.user, interviewId))) return res.status(404).json({ error: 'Interview not found.' });
      where.evaluatorId = req.user.id;
    }

    const evaluations = await prisma.evaluation.findMany({
      where,
      include: { evaluator: { select: { id: true, email: true, role: true, admin: { select: { name: true } } } } }
    });
    return res.json(evaluations.map((e) => ({ ...e, scores: e.scores ? JSON.parse(e.scores) : null })));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to retrieve evaluations.' });
  }
}

/**
 * PUT /interviews/evaluations/:id - an evaluator edits only their own sheet.
 */
async function updateEvaluation(req, res) {
  const body = req.body || {};

  try {
    const evaluation = await prisma.evaluation.findUnique({
      where: { id: req.params.id },
      include: { interview: { select: { id: true, status: true, rubricId: true, jobId: true, job: { select: { type: true } } } } }
    });
    if (!evaluation || evaluation.evaluatorId !== req.user.id) {
      return res.status(404).json({ error: 'Evaluation not found.' });
    }
    if (evaluation.interview.status === 'CANCELLED') {
      return res.status(409).json({ error: 'This interview was cancelled.' });
    }
    if (Date.now() > editableUntil(evaluation).getTime()) return res.status(403).json({ error: editClosedMessage });

    const data = {};
    if (body.scores !== undefined) {
      const rubric = evaluation.rubricId
        ? await prisma.evaluationRubric.findUnique({ where: { id: evaluation.rubricId } }).then((r) => (r ? { ...r, criteria: parseCriteria(r.criteria) } : null))
        : await rubricForInterview(evaluation.interview);
      if (!rubric) return res.status(409).json({ error: 'The scoring sheet for this evaluation no longer exists.' });
      const parsed = parseScores(rubric.criteria, body.scores);
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      Object.assign(data, { rubricId: rubric.id, scores: JSON.stringify(parsed.scores), totalScore: weightedScore(rubric.criteria, parsed.scores) });
    }
    if (body.recommendation !== undefined) {
      if (!RECOMMENDATIONS.includes(body.recommendation)) return res.status(400).json({ error: 'Invalid recommendation.' });
      data.recommendation = body.recommendation;
    }
    if (body.remarks !== undefined) data.remarks = cleanString(body.remarks, 3000);

    const updated = await prisma.evaluation.update({ where: { id: evaluation.id }, data });

    await logAuditAction({
      action: 'EVALUATION_UPDATED',
      userId: req.user.id,
      targetType: 'Evaluation',
      targetId: evaluation.id,
      details: { fields: Object.keys(data) },
      req
    });

    return res.json({ message: 'Evaluation updated.', evaluation: updated });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update evaluation.' });
  }
}

/**
 * POST /interviews/:id/recuse { reason } - a panel member declares a conflict of interest and steps aside.
 * Their access to the interview ends at once and HR is told so a replacement can be arranged.
 */
async function recuseFromInterview(req, res) {
  const reason = cleanString(req.body?.reason, 1000);
  if (reason.length < 10) return res.status(400).json({ error: 'Please describe the conflict of interest (at least a sentence).' });

  try {
    const interview = await prisma.interview.findUnique({
      where: { id: req.params.id },
      select: { id: true, status: true, title: true, job: { select: { position: true } } }
    });
    if (!interview || !(await isPanelistOf(req.user, interview.id))) return res.status(404).json({ error: 'Interview not found.' });
    if (interview.status === 'COMPLETED') return res.status(409).json({ error: 'This interview is already completed.' });

    const submitted = await prisma.evaluation.count({ where: { interviewId: interview.id, evaluatorId: req.user.id } });
    if (submitted > 0) return res.status(409).json({ error: 'You have already scored this interview, so you cannot recuse from it now. Contact HR.' });

    await prisma.recusal.create({ data: { interviewId: interview.id, userId: req.user.id, email: req.user.email, reason } });

    await logAuditAction({
      action: 'INTERVIEW_RECUSAL', userId: req.user.id, targetType: 'Interview', targetId: interview.id, severity: 'WARNING',
      summary: `${req.user.email} recused from "${interview.title || interview.job?.position}" for a conflict of interest`, details: { reason }, req
    });
    notifyStaff({
      permissions: 'interviews.manage',
      content: `${req.user.name || req.user.email} recused from "${interview.title || interview.job?.position}": ${reason.slice(0, 120)}. A replacement panelist may be needed.`,
      type: 'INTERVIEW', link: '/admin/interviews'
    });

    return res.status(201).json({ message: 'You have been removed from this interview. HR has been told.' });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'You have already recused from this interview.' });
    console.error('Recusal error:', error);
    return res.status(500).json({ error: 'Failed to record the recusal.' });
  }
}

/**
 * GET /interviews/:id/results - HR's consolidated panel sheet: every member's score per criterion and the average.
 */
async function getPanelResults(req, res) {
  try {
    const interview = await prisma.interview.findUnique({
      where: { id: req.params.id },
      include: {
        job: { select: { type: true, position: true } },
        selectedMembers: { include: { member: { select: { name: true, email: true } } } },
        recusals: true,
        evaluations: { include: { evaluator: { select: { email: true, admin: { select: { name: true } } } } } }
      }
    });
    if (!interview) return res.status(404).json({ error: 'Interview not found.' });
    const rubric = await rubricForInterview(interview);
    const sheets = interview.evaluations.map((e) => ({
      evaluator: e.evaluator?.admin?.name || e.evaluator?.email,
      email: e.evaluator?.email,
      scores: e.scores ? JSON.parse(e.scores) : null,
      total: e.totalScore,
      recommendation: e.recommendation,
      remarks: e.remarks
    }));
    const average = sheets.length ? Math.round((sheets.reduce((s, x) => s + x.total, 0) / sheets.length) * 100) / 100 : null;
    const recusedEmails = new Set(interview.recusals.map((r) => r.email.toLowerCase()));
    const pending = interview.selectedMembers
      .filter((m) => !recusedEmails.has(m.member.email.toLowerCase()) && !sheets.some((x) => (x.email || '').toLowerCase() === m.member.email.toLowerCase()))
      .map((m) => m.member.name);
    return res.json({ rubric, sheets, average, pending, recusals: interview.recusals.map((r) => ({ email: r.email, reason: r.reason, at: r.createdAt })) });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to build the panel results.' });
  }
}

/**
 * GET /interviews/evaluations-overview - HR's view of every interview: the panel, each panelist's status, and
 * every score sheet in full (per criterion, total, recommendation, remarks). Optional ?panelId= & ?jobId= & ?status=
 * (complete | pending) filters.
 */
async function getEvaluationsOverview(req, res) {
  try {
    const where = { status: { not: 'CANCELLED' } };
    if (req.query.panelId) where.panelId = String(req.query.panelId);
    if (req.query.jobId) where.jobId = String(req.query.jobId);

    const interviews = await prisma.interview.findMany({
      where,
      orderBy: [{ scheduledAt: 'desc' }, { date: 'desc' }],
      take: 300,
      include: {
        job: { select: { id: true, vacancyNumber: true, position: true, department: true, type: true } },
        panel: { select: { id: true, name: true, code: true } },
        candidate: { select: { id: true, name: true } },
        candidates: { include: { candidate: { select: { id: true, name: true } }, application: { select: { applicationNumber: true } } } },
        selectedMembers: { include: { member: { select: { id: true, name: true, email: true, designation: true } } } },
        recusals: true,
        evaluations: { include: { evaluator: { select: { id: true, email: true, admin: { select: { name: true } } } } } }
      }
    });

    const rubricCache = new Map();
    const rubricById = async (id) => {
      if (!rubricCache.has(id)) {
        const r = await prisma.evaluationRubric.findUnique({ where: { id } });
        rubricCache.set(id, r ? { id: r.id, name: r.name, criteria: parseCriteria(r.criteria) } : null);
      }
      return rubricCache.get(id);
    };

    const out = [];
    for (const iv of interviews) {
      const sheetRubricId = iv.evaluations.find((e) => e.rubricId)?.rubricId;
      const rubric = sheetRubricId ? await rubricById(sheetRubricId) : await rubricForInterview(iv);
      const recused = new Map(iv.recusals.map((r) => [r.email.toLowerCase(), r]));
      const byEmail = new Map(iv.evaluations.map((e) => [(e.evaluator?.email || '').toLowerCase(), e]));
      const sheetOf = (e) => ({
        id: e.id,
        scores: e.scores ? JSON.parse(e.scores) : null,
        total: e.totalScore,
        recommendation: e.recommendation,
        remarks: e.remarks,
        submittedAt: e.createdAt,
        updatedAt: e.updatedAt
      });

      const panelists = iv.selectedMembers.map(({ member }) => {
        const key = member.email.toLowerCase();
        const sheet = byEmail.get(key);
        const recusal = recused.get(key);
        return {
          name: member.name,
          email: member.email,
          designation: member.designation,
          status: recusal ? 'RECUSED' : sheet ? 'SCORED' : 'PENDING',
          recusalReason: recusal?.reason || null,
          sheet: sheet ? sheetOf(sheet) : null
        };
      });
      // Scores from someone no longer listed on the panel are still shown.
      const listed = new Set(iv.selectedMembers.map(({ member }) => member.email.toLowerCase()));
      for (const e of iv.evaluations) {
        const email = (e.evaluator?.email || '').toLowerCase();
        if (!listed.has(email)) {
          panelists.push({ name: e.evaluator?.admin?.name || e.evaluator?.email, email: e.evaluator?.email, designation: null, status: 'SCORED', recusalReason: null, sheet: sheetOf(e) });
        }
      }

      const scored = panelists.filter((p) => p.status === 'SCORED');
      const average = scored.length ? Math.round((scored.reduce((s, p) => s + p.sheet.total, 0) / scored.length) * 100) / 100 : null;
      const counting = panelists.filter((p) => p.status !== 'RECUSED').length;
      const complete = counting > 0 && scored.length >= counting;
      if (req.query.status === 'complete' && !complete) continue;
      if (req.query.status === 'pending' && complete) continue;

      const names = (iv.candidates || []).map((c) => ({ name: c.candidate?.name, applicationNumber: c.application?.applicationNumber })).filter((c) => c.name);
      out.push({
        id: iv.id,
        title: iv.title,
        status: iv.status,
        scheduledAt: iv.scheduledAt || iv.date,
        time: iv.startTime || iv.time,
        job: iv.job,
        panel: iv.panel,
        candidates: names.length ? names : [{ name: iv.candidate?.name || 'Candidate' }],
        rubric,
        panelists,
        average,
        scoredCount: scored.length,
        panelistCount: counting,
        complete
      });
    }
    return res.json(out);
  } catch (error) {
    console.error('Evaluations overview error:', error);
    return res.status(500).json({ error: 'Failed to load the evaluations overview.' });
  }
}

module.exports = {
  getEvaluationsOverview,
  getRubric,
  submitEvaluation,
  getEvaluationsByInterview,
  updateEvaluation,
  recuseFromInterview,
  getPanelResults,
  EDIT_WINDOW_MS,
  editableUntil
};

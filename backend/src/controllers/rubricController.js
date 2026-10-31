const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { cleanString } = require('../utils/validate');

const APPLIES_TO = ['ANY', 'TEACHING', 'NON_TEACHING', 'CUSTOM'];

const crit = (key, label, max = 10, weight = 1) => ({ key, label, max, weight });

// Created on first use so a fresh install is immediately usable. HR edits or adds to these.
const DEFAULT_RUBRICS = [
  {
    name: 'Faculty interview', appliesTo: 'TEACHING', isDefault: false,
    criteria: [
      crit('subject', 'Subject knowledge', 10, 2), crit('demo', 'Demo lecture / teaching ability', 10, 2),
      crit('research', 'Research & publications', 10, 1.5), crit('communication', 'Communication', 10, 1),
      crit('experience', 'Relevant experience', 10, 1)
    ]
  },
  {
    name: 'Non-teaching interview', appliesTo: 'NON_TEACHING', isDefault: false,
    criteria: [
      crit('role', 'Role-specific skills', 10, 2), crit('experience', 'Relevant experience', 10, 1.5),
      crit('problem', 'Problem solving', 10, 1), crit('communication', 'Communication', 10, 1)
    ]
  },
  {
    name: 'General interview', appliesTo: 'ANY', isDefault: true,
    criteria: [
      crit('communication', 'Communication', 10, 1), crit('technical', 'Technical knowledge', 10, 1),
      crit('experience', 'Experience', 10, 1), crit('domain', 'Domain expertise', 10, 1)
    ]
  }
];

function parseCriteria(raw) {
  try { return JSON.parse(raw || '[]'); } catch { return []; }
}

const present = (r) => ({ ...r, criteria: parseCriteria(r.criteria) });

async function ensureDefaults() {
  const count = await prisma.evaluationRubric.count();
  if (count > 0) return;
  for (const r of DEFAULT_RUBRICS) {
    await prisma.evaluationRubric.create({ data: { ...r, criteria: JSON.stringify(r.criteria) } });
  }
}

/** Which rubric scores this interview: the one chosen for it, else the one for the vacancy type, else the default. */
async function rubricForInterview(interview) {
  await ensureDefaults();
  let rubric = null;
  if (interview.rubricId) rubric = await prisma.evaluationRubric.findFirst({ where: { id: interview.rubricId, active: true } });
  if (!rubric) {
    const type = interview.job?.type || (interview.jobId ? (await prisma.job.findUnique({ where: { id: interview.jobId }, select: { type: true } }))?.type : null);
    if (type) rubric = await prisma.evaluationRubric.findFirst({ where: { appliesTo: type, active: true }, orderBy: { createdAt: 'asc' } });
  }
  if (!rubric) rubric = await prisma.evaluationRubric.findFirst({ where: { active: true, OR: [{ isDefault: true }, { appliesTo: 'ANY' }] }, orderBy: { isDefault: 'desc' } });
  return rubric ? present(rubric) : null;
}

/** Weighted percentage (0-100) of scores against the rubric's criteria. */
function weightedScore(criteria, scores) {
  const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0) || 1;
  const got = criteria.reduce((sum, c) => sum + (scores[c.key] / c.max) * c.weight, 0);
  return Math.round((got / totalWeight) * 10000) / 100;
}

function validateCriteria(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 15) return { error: 'A rubric needs between 1 and 15 criteria.' };
  const seen = new Set();
  const out = [];
  for (const [i, c] of input.entries()) {
    const label = cleanString(c?.label, 80);
    const max = Number(c?.max);
    const weight = Number(c?.weight);
    if (!label) return { error: `Criterion ${i + 1} needs a name.` };
    if (!Number.isInteger(max) || max < 1 || max > 100) return { error: `"${label}": the maximum score must be a whole number from 1 to 100.` };
    if (!(weight > 0) || weight > 100) return { error: `"${label}": the weight must be greater than 0.` };
    let key = cleanString(c?.key, 40) || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `c${i + 1}`;
    while (seen.has(key)) key += '_';
    seen.add(key);
    out.push({ key, label, max, weight });
  }
  return { criteria: out };
}

/** GET /admin/rubrics */
async function listRubrics(req, res) {
  try {
    await ensureDefaults();
    const rows = await prisma.evaluationRubric.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'asc' }] });
    return res.json(rows.map(present));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load rubrics.' });
  }
}

function parseBody(body) {
  const name = cleanString(body?.name, 120);
  if (!name) return { error: 'Give the rubric a name.' };
  const appliesTo = APPLIES_TO.includes(body?.appliesTo) ? body.appliesTo : 'ANY';
  const c = validateCriteria(body?.criteria);
  if (c.error) return c;
  return { name, appliesTo, criteria: JSON.stringify(c.criteria), isDefault: Boolean(body?.isDefault), active: body?.active !== false };
}

/** POST /admin/rubrics */
async function createRubric(req, res) {
  const parsed = parseBody(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    if (parsed.isDefault) await prisma.evaluationRubric.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    const rubric = await prisma.evaluationRubric.create({ data: { ...parsed, createdById: req.user.id } });
    await logAuditAction({ action: 'RUBRIC_CREATED', userId: req.user.id, targetType: 'EvaluationRubric', targetId: rubric.id, details: { name: parsed.name }, req });
    return res.status(201).json(present(rubric));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save the rubric.' });
  }
}

/** PUT /admin/rubrics/:id - past evaluations keep the scores they recorded. */
async function updateRubric(req, res) {
  const parsed = parseBody(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const existing = await prisma.evaluationRubric.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Rubric not found.' });
    if (parsed.isDefault) await prisma.evaluationRubric.updateMany({ where: { isDefault: true, id: { not: existing.id } }, data: { isDefault: false } });
    const rubric = await prisma.evaluationRubric.update({ where: { id: existing.id }, data: parsed });
    await logAuditAction({ action: 'RUBRIC_UPDATED', userId: req.user.id, targetType: 'EvaluationRubric', targetId: rubric.id, details: { name: parsed.name }, req });
    return res.json(present(rubric));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to save the rubric.' });
  }
}

/** DELETE /admin/rubrics/:id - rubrics already used by an evaluation are deactivated, not removed. */
async function deleteRubric(req, res) {
  try {
    const existing = await prisma.evaluationRubric.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Rubric not found.' });
    const used = (await prisma.evaluation.count({ where: { rubricId: existing.id } })) + (await prisma.interview.count({ where: { rubricId: existing.id } }));
    if (used > 0) {
      await prisma.evaluationRubric.update({ where: { id: existing.id }, data: { active: false, isDefault: false } });
    } else {
      await prisma.evaluationRubric.delete({ where: { id: existing.id } });
    }
    await logAuditAction({ action: 'RUBRIC_REMOVED', userId: req.user.id, targetType: 'EvaluationRubric', targetId: existing.id, details: { name: existing.name, deactivated: used > 0 }, req });
    return res.json({ message: used > 0 ? 'The rubric is in use, so it was switched off instead of deleted.' : 'Rubric deleted.' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to remove the rubric.' });
  }
}

module.exports = { listRubrics, createRubric, updateRubric, deleteRubric, rubricForInterview, weightedScore, parseCriteria, DEFAULT_RUBRICS };

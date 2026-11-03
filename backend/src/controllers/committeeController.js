const prisma = require('../services/prisma');
const { isAdminRole, interviewsOfMember } = require('../utils/access');
const { rubricForInterview } = require('./rubricController');
const { editableUntil } = require('./evaluationController');

/**
 * Applications are shown to the panel on merit alone: contact details and
 * storage internals are never returned.
 */
const applicationForPanel = {
  id: true,
  applicationNumber: true,
  qualifications: true,
  experience: true,
  researchDetails: true,
  skillsCertificates: true
};

/**
 * GET /committee/assignments - interviews on which the signed-in member sits (not recused, not cancelled).
 * Each carries the member's own score sheet and the rubric to score against.
 */
async function getCommitteeAssignments(req, res) {
  try {
    // "My evaluations" is only the interviews this person sits on, admins included: they cannot score the others.
    const where = interviewsOfMember(req.user.email);

    const interviews = await prisma.interview.findMany({
      where,
      include: {
        candidate: { select: { id: true, name: true } },
        candidates: { include: { candidate: { select: { id: true, name: true } } } },
        job: { select: { id: true, type: true, position: true, department: true, qualification: true, experience: true } },
        application: { select: applicationForPanel },
        // Only the member's own score sheet is shown (independent scoring).
        evaluations: { where: { evaluatorId: req.user.id } }
      },
      orderBy: [{ scheduledAt: 'asc' }, { date: 'asc' }],
      take: 200
    });

    const withRubric = [];
    for (const iv of interviews) {
      // serverNow lets the browser run the edit countdown against the server's clock, not its own.
      const serverNow = new Date().toISOString();
      const evaluations = iv.evaluations.map((e) => ({ ...e, editableUntil: editableUntil(e).toISOString(), serverNow }));
      withRubric.push({ ...iv, evaluations, rubric: await rubricForInterview(iv) });
    }
    return res.json(withRubric);
  } catch (error) {
    console.error('Fetch committee assignments error:', error);
    return res.status(500).json({ error: 'Failed to retrieve committee assignments.' });
  }
}

/**
 * GET /committee/candidates/:id - candidate dossier for an assigned interview.
 */
async function getCommitteeCandidateById(req, res) {
  const { id } = req.params;

  try {
    const assigned = await prisma.interview.findMany({
      where: {
        ...(isAdminRole(req.user.role) ? { status: { not: 'CANCELLED' } } : interviewsOfMember(req.user.email)),
        OR: [{ candidateId: id }, { candidates: { some: { candidateId: id } } }]
      },
      select: { jobId: true }
    });

    if (assigned.length === 0) {
      return res.status(404).json({ error: 'Candidate dossier not found.' });
    }
    const jobIds = [...new Set(assigned.map((a) => a.jobId))];

    const candidate = await prisma.applicant.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        applications: {
          where: { jobId: { in: jobIds } },
          select: {
            id: true,
            applicationNumber: true,
            status: true,
            personalInfo: true,
            qualifications: true,
            experience: true,
            researchDetails: true,
            skillsCertificates: true,
            references: true,
            job: { select: { id: true, position: true, department: true, qualification: true, experience: true } },
            documents: { select: { id: true, documentType: true, originalName: true, fileSize: true, mimeType: true } }
          }
        }
      }
    });

    if (!candidate) return res.status(404).json({ error: 'Candidate dossier not found.' });
    return res.json(candidate);
  } catch (error) {
    console.error('Fetch committee candidate error:', error);
    return res.status(500).json({ error: 'Failed to retrieve candidate dossier.' });
  }
}

module.exports = {
  getCommitteeAssignments,
  getCommitteeCandidateById
};

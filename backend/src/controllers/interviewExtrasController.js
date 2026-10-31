const prisma = require('../services/prisma');
const { logAuditAction } = require('../services/auditService');
const { isAdminRole, isPanelistOf } = require('../utils/access');
const { cleanString } = require('../utils/validate');
const { notifyStaff } = require('../services/staffNotify');
const { findConflicts, conflictMessage, combineDateAndTime, startOfInterview, buildIcs } = require('../services/interviewScheduling');

/**
 * POST /interviews/check-conflicts { date|scheduledAt, time?, durationMinutes?, panelistMemberIds[], candidateIds[], excludeInterviewId? }
 * Lets the scheduling form warn before saving.
 */
async function checkConflicts(req, res) {
  const b = req.body || {};
  const start = b.scheduledAt ? new Date(b.scheduledAt) : combineDateAndTime(b.date || b.interviewDate, b.time || b.startTime);
  if (!start || Number.isNaN(start.getTime())) return res.status(400).json({ error: 'A valid date and time are required.' });
  try {
    const conflicts = await findConflicts({
      start,
      durationMinutes: b.durationMinutes,
      memberIds: [].concat(b.panelistMemberIds || b.panelistIds || []),
      candidateIds: [].concat(b.candidateIds || (b.candidateId ? [b.candidateId] : [])),
      excludeInterviewId: b.excludeInterviewId || null
    });
    return res.json({ conflicts, message: conflicts.length ? conflictMessage(conflicts) : null });
  } catch (error) {
    return res.status(500).json({ error: 'Could not check for clashes.' });
  }
}

/**
 * GET /interviews/:id/ics - calendar invitation. HR, the candidate, and panel members can download it.
 */
async function downloadIcs(req, res) {
  try {
    const iv = await prisma.interview.findUnique({
      where: { id: req.params.id },
      include: {
        job: { select: { position: true } },
        candidates: { select: { candidateId: true } },
        selectedMembers: { include: { member: { select: { name: true, email: true } } } }
      }
    });
    if (!iv) return res.status(404).json({ error: 'Interview not found.' });

    const role = req.user.role;
    const isCandidate = role === 'APPLICANT' && (iv.candidateId === req.user.applicantId || iv.candidates.some((c) => c.candidateId === req.user.applicantId));
    const allowed = isAdminRole(role) || isCandidate || (role === 'COMMITTEE_MEMBER' && (await isPanelistOf(req.user, iv.id)));
    if (!allowed) return res.status(404).json({ error: 'Interview not found.' });

    const ics = buildIcs({
      id: iv.id,
      title: iv.title || `Interview - ${iv.job?.position || 'DYPIU'}`,
      start: startOfInterview(iv),
      durationMinutes: iv.durationMinutes,
      location: iv.zoomJoinUrl || iv.meetingLink || iv.venue || 'DYPIU Pune',
      description: [iv.round, iv.notes, iv.zoomJoinUrl ? `Join: ${iv.zoomJoinUrl}` : ''].filter(Boolean).join('\n'),
      url: iv.zoomJoinUrl || iv.meetingLink || undefined,
      cancelled: iv.status === 'CANCELLED'
    });
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="interview-${iv.id.slice(0, 8)}.ics"`);
    return res.send(ics);
  } catch (error) {
    return res.status(500).json({ error: 'Could not create the calendar file.' });
  }
}

/**
 * POST /interviews/:id/rsvp { response: 'CONFIRMED' | 'DECLINED', note? } - the candidate answers the invitation.
 */
async function rsvp(req, res) {
  const response = req.body?.response;
  const note = cleanString(req.body?.note, 500);
  if (!['CONFIRMED', 'DECLINED'].includes(response)) return res.status(400).json({ error: 'Response must be CONFIRMED or DECLINED.' });
  if (response === 'DECLINED' && !note) return res.status(400).json({ error: 'Please tell us why you cannot attend, so HR can offer another slot.' });

  try {
    const link = await prisma.interviewCandidate.findFirst({
      where: { interviewId: req.params.id, candidateId: req.user.applicantId || '' },
      include: { interview: { select: { id: true, status: true, title: true, job: { select: { position: true } } } }, candidate: { select: { name: true } } }
    });
    if (!link) return res.status(404).json({ error: 'Interview not found.' });
    if (['CANCELLED', 'COMPLETED'].includes(link.interview.status)) return res.status(409).json({ error: 'This interview can no longer be answered.' });

    await prisma.interviewCandidate.update({ where: { id: link.id }, data: { rsvpStatus: response, rsvpAt: new Date(), rsvpNote: note || null } });
    await logAuditAction({ action: 'INTERVIEW_RSVP', userId: req.user.id, targetType: 'Interview', targetId: link.interviewId, details: { response, note }, req });
    notifyStaff({
      permissions: 'interviews.manage',
      content: `${link.candidate?.name || 'A candidate'} ${response === 'CONFIRMED' ? 'confirmed' : 'declined'} the interview for ${link.interview.job?.position || 'a vacancy'}${note ? `: ${note}` : ''}`,
      type: 'INTERVIEW', link: '/admin/interviews'
    });
    return res.json({ message: response === 'CONFIRMED' ? 'Thank you, your attendance is confirmed.' : 'We have noted that you cannot attend. HR will contact you.' });
  } catch (error) {
    console.error('RSVP error:', error);
    return res.status(500).json({ error: 'Failed to record your response.' });
  }
}

module.exports = { checkConflicts, downloadIcs, rsvp };

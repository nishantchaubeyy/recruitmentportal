const fs = require('fs');
const path = require('path');
const prisma = require('../services/prisma');
const { ineligibleMembers, ineligibleMessage } = require('../utils/panelScope');
const { ensurePanelistAccounts } = require('../services/panelistAccounts');
const storageService = require('../services/storageService');
const { logAuditAction } = require('../services/auditService');
const { createZoomMeeting } = require('../services/zoomService');
const { STATUS_LABELS } = require('../constants/statuses');
const {
  sendInterviewScheduledEmail,
  sendInterviewCancelledEmail,
  sendCandidateInterviewInvite,
  sendPanelistInterviewInvite
} = require('../services/emailService');
const { isAdminRole, isPanelistOf, isCommittee, interviewsOfMember } = require('../utils/access');
const { notifyStaff } = require('../services/staffNotify');
const { findConflicts, conflictMessage, combineDateAndTime, formatIstTime, buildIcs, icsAttachment } = require('../services/interviewScheduling');

/**
 * Helper to resolve candidate recipient email & display name.
 */
function resolveCandidateContact(candidate, application) {
  let email = '';
  let name = candidate?.name || 'Candidate';

  if (candidate?.user?.email) {
    email = candidate.user.email;
  }

  if (application) {
    try {
      const contact = typeof application.contactDetails === 'string'
        ? JSON.parse(application.contactDetails)
        : application.contactDetails || {};
      const personal = typeof application.personalInfo === 'string'
        ? JSON.parse(application.personalInfo)
        : application.personalInfo || {};

      if (!email) {
        email = contact.email || personal.email || '';
      }
      if (personal.fullName) {
        name = personal.fullName;
      } else if (personal.firstName || personal.lastName) {
        name = `${personal.firstName || ''} ${personal.lastName || ''}`.trim();
      } else if (contact.name) {
        name = contact.name;
      }
    } catch (e) {
      // ignore parse errors
    }
  }

  return { email: email.trim().toLowerCase(), name };
}

/**
 * Schedule a new Zoom Interview (HR / Admin).
 * Supports selecting SINGLE or MULTIPLE candidates for the SAME Zoom meeting link.
 */

/**
 * Resolves candidate's Resume and CV files for panelist email attachments.
 * If separate resume and CV are present, attaches both.
 * If file not on disk or missing, gracefully falls back or omits.
 */
async function getCandidateResumeAndCvAttachments(applicationId, candidateId, candidateName = 'Candidate') {
  const attachments = [];
  const seenPaths = new Set();
  const cleanName = String(candidateName || 'Candidate').replace(/[^a-zA-Z0-9_-]/g, '_');

  try {
    // 1. Search ApplicationDocument
    if (applicationId) {
      const appDocs = await prisma.applicationDocument.findMany({
        where: { applicationId }
      });

      for (const doc of appDocs) {
        const type = (doc.documentType || '').toLowerCase();
        const origName = (doc.originalName || '').toLowerCase();
        const isMatch = type === 'resume' || type.includes('cv') || origName.includes('resume') || origName.includes('cv');

        if (isMatch && doc.filePath && storageService.fileExists(doc.filePath)) {
          const absPath = storageService.getFileLocation(doc.filePath);
          if (!seenPaths.has(absPath)) {
            seenPaths.add(absPath);
            const buf = fs.readFileSync(absPath);
            attachments.push({
              filename: `${cleanName}_${doc.originalName || 'Resume.pdf'}`,
              content: buf,
              contentType: doc.mimeType || 'application/pdf'
            });
          }
        }
      }
    }

    // 2. Search CandidateDocument
    if (candidateId) {
      const candDocs = await prisma.candidateDocument.findMany({
        where: { candidateId },
        include: { documentRequestItem: true }
      });

      for (const cDoc of candDocs) {
        const itemType = (cDoc.documentRequestItem?.documentType || '').toLowerCase();
        const itemName = (cDoc.documentRequestItem?.documentName || '').toLowerCase();
        const fileName = (cDoc.fileName || '').toLowerCase();
        const isMatch = itemType === 'resume' || itemType.includes('cv') ||
          itemName.includes('resume') || itemName.includes('cv') ||
          fileName.includes('resume') || fileName.includes('cv');

        if (isMatch && cDoc.filePath && storageService.fileExists(cDoc.filePath)) {
          const absPath = storageService.getFileLocation(cDoc.filePath);
          if (!seenPaths.has(absPath)) {
            seenPaths.add(absPath);
            const buf = fs.readFileSync(absPath);
            attachments.push({
              filename: `${cleanName}_${cDoc.fileName || 'Resume_CV.pdf'}`,
              content: buf,
              contentType: cDoc.fileType || 'application/pdf'
            });
          }
        }
      }
    }

    // 3. Fallback: If no uploaded resume was found, generate applicant PDF dossier
    if (attachments.length === 0 && applicationId) {
      try {
        const fullApp = await prisma.application.findUnique({
          where: { id: applicationId },
          include: {
            job: { include: { school: true, departmentRef: true } },
            applicant: { include: { user: { select: { id: true, email: true } } } }
          }
        });
        if (fullApp) {
          const { generateApplicationPdf } = require('../services/pdfService');
          const pdfBuffer = await generateApplicationPdf(fullApp);
          if (pdfBuffer && pdfBuffer.length > 0) {
            attachments.push({
              filename: `${cleanName}_Application_CV_Dossier.pdf`,
              content: pdfBuffer,
              contentType: 'application/pdf'
            });
          }
        }
      } catch (pdfErr) {
        console.warn('[Attachments] Fallback dossier generation failed:', pdfErr.message);
      }
    }
  } catch (err) {
    console.error('[Attachments] Error retrieving resume/CV attachments:', err.message);
  }

  return attachments;
}

// ---- application status rules for scheduling ---------------------------------------------------------
// An interview can be arranged for anyone still in the running. Earlier stages are advanced
// automatically (and recorded in the history) so the pipeline never skips a step silently.
const SCHEDULABLE_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'WAITLISTED', 'INTERVIEW_SCHEDULED'];

function schedulingBlockedMessage(blocked) {
  const names = blocked.map((a) => `${a.applicant?.name || a.applicationNumber} (${STATUS_LABELS[a.status] || a.status})`).join(', ');
  return `An interview cannot be scheduled for: ${names}. Only candidates who are submitted, under review, shortlisted, waitlisted or already scheduled can be invited.`;
}

/** Move an application to INTERVIEW_SCHEDULED, recording an implicit shortlisting step when needed. */
async function advanceToInterviewScheduled(tx, app, userId, comment) {
  if (app.status === 'INTERVIEW_SCHEDULED') return;
  if (['SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(app.status)) {
    await tx.applicationStatusHistory.create({
      data: {
        applicationId: app.id,
        previousStatus: app.status,
        newStatus: 'SHORTLISTED',
        changedByUserId: userId,
        comment: 'Shortlisted automatically when an interview was arranged.'
      }
    });
  }
  const claimed = await tx.application.updateMany({
    where: { id: app.id, status: app.status },
    data: { status: 'INTERVIEW_SCHEDULED' }
  });
  if (claimed.count !== 1) throw new Error('The application status changed while scheduling. Please refresh and try again.');
  await tx.applicationStatusHistory.create({
    data: {
      applicationId: app.id,
      previousStatus: ['SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(app.status) ? 'SHORTLISTED' : app.status,
      newStatus: 'INTERVIEW_SCHEDULED',
      changedByUserId: userId,
      comment
    }
  });
}

async function createInterview(req, res) {
  const {
    title,
    jobId,
    date,
    interviewDate,
    time,
    startTime,
    endTime,
    zoomLink,
    meetingLink,
    zoomMeetingId,
    zoomPassword,
    interviewerName,
    interviewType,
    notes,
    mode,
    venue,
    round,
    candidateIds = [],
    candidateId,
    applicationIds = [],
    applicationId,
    panelMemberUserIds = [],
    panelId,
    panelistMemberIds = []
  } = req.body;

  const targetDate = interviewDate || date;
  const targetStartTime = startTime || time || '10:00 AM';
  const targetEndTime = endTime || '';
  const targetZoomLink = zoomLink || meetingLink || '';
  const targetTitle = title || `Interview - ${interviewType || 'Round 1'}`;

  // Normalize candidate IDs (support array or single candidateId)
  let selectedCandidateIds = Array.isArray(candidateIds) ? [...candidateIds] : [];
  if (candidateId && !selectedCandidateIds.includes(candidateId)) {
    selectedCandidateIds.push(candidateId);
  }

  if (!jobId || !targetDate || selectedCandidateIds.length === 0) {
    return res.status(400).json({
      error: 'Job opening, interview date, and at least one candidate are required.'
    });
  }

  try {
    const job = await prisma.job.findUnique({
      where: { id: jobId }
    });

    if (!job) {
      return res.status(404).json({ error: 'Job opening not found.' });
    }

    // Resolve applications for all selected candidates
    const candidateApplications = await prisma.application.findMany({
      where: {
        applicantId: { in: selectedCandidateIds },
        jobId: jobId
      },
      include: {
        applicant: { include: { user: { select: { id: true, email: true } } } }
      }
    });

    // Every selected candidate needs an application for this vacancy that is still in the running.
    const missing = selectedCandidateIds.filter((id) => !candidateApplications.some((a) => a.applicantId === id));
    if (missing.length > 0) {
      return res.status(400).json({ error: 'One or more selected candidates have not applied for this vacancy.' });
    }
    const blocked = candidateApplications.filter((a) => !SCHEDULABLE_STATUSES.includes(a.status));
    if (blocked.length > 0) {
      return res.status(400).json({ error: schedulingBlockedMessage(blocked) });
    }

    if (Array.isArray(panelistMemberIds) && panelistMemberIds.length > 0) {
      const barred = await ineligibleMembers(prisma, panelistMemberIds, job);
      if (barred.length) return res.status(400).json({ error: ineligibleMessage(barred, job) });
    }

    // Double-booking check (panelists and candidates). HR can knowingly override with force = true.
    const requestedStart = combineDateAndTime(targetDate, targetStartTime);
    if (!req.body.force && requestedStart) {
      const conflicts = await findConflicts({ start: requestedStart, durationMinutes: req.body.durationMinutes || 30, memberIds: Array.isArray(panelistMemberIds) ? panelistMemberIds : [], candidateIds: selectedCandidateIds });
      if (conflicts.length) return res.status(409).json({ error: conflictMessage(conflicts), conflicts });
    }

    // Create Interview record in database
    const primaryCandidateId = selectedCandidateIds[0];
    const primaryApp = candidateApplications.find(a => a.applicantId === primaryCandidateId) || candidateApplications[0];

    const interview = await prisma.$transaction(async (tx) => {
      const created = await tx.interview.create({
        data: {
          title: targetTitle,
          jobId,
          applicationId: primaryApp ? primaryApp.id : applicationId || null,
          candidateId: primaryCandidateId,
          panelId: panelId || null,
          date: new Date(targetDate),
          time: targetStartTime,
          startTime: targetStartTime,
          endTime: targetEndTime,
          mode: mode || (targetZoomLink ? 'ZOOM' : 'IN_PERSON'),
          venue: venue || (targetZoomLink ? 'Zoom Video Conference' : 'DYPIU Pune Campus'),
          meetingLink: targetZoomLink,
          zoomLink: targetZoomLink,
          zoomMeetingId: zoomMeetingId || null,
          zoomPassword: zoomPassword || null,
          interviewerName: interviewerName || null,
          interviewType: interviewType || 'Technical',
          notes: notes || null,
          round: round || interviewType || 'Round 1',
          status: 'SCHEDULED',
          emailStatus: 'PENDING'
        }
      });

      // Link all selected candidates to this interview via InterviewCandidate
      for (const cId of selectedCandidateIds) {
        const app = candidateApplications.find(a => a.applicantId === cId);
        await tx.interviewCandidate.create({
          data: {
            interviewId: created.id,
            candidateId: cId,
            applicationId: app ? app.id : null,
            emailStatus: 'PENDING'
          }
        });

        // Update application status to INTERVIEW_SCHEDULED (with history)
        if (app) {
          await advanceToInterviewScheduled(
            tx, app, req.user.id,
            `Interview scheduled on ${new Date(targetDate).toLocaleDateString('en-IN')} at ${targetStartTime}${targetZoomLink ? ' via meeting link' : ''}.`
          );
        }
      }

      // Assign Panelists if provided
      if (Array.isArray(panelistMemberIds) && panelistMemberIds.length > 0) {
        for (const memberId of panelistMemberIds) {
          await tx.interviewPanelist.create({
            data: {
              interviewId: created.id,
              memberId
            }
          }).catch(err => console.warn('Could not link panelist member:', err.message));
        }
      }

      return created;
    });

    // Asynchronously dispatch personalized emails with Zoom link to ALL selected candidates
    let emailsSentCount = 0;
    for (const cId of selectedCandidateIds) {
      try {
        const candidateRecord = await prisma.applicant.findUnique({
          where: { id: cId },
          include: { user: { select: { id: true, email: true } } }
        });
        const app = candidateApplications.find(a => a.applicantId === cId);
        const contact = resolveCandidateContact(candidateRecord, app);

        if (contact.email) {
          const mailRes = await sendInterviewScheduledEmail({
            attachments: requestedStart ? [icsAttachment(buildIcs({
              id: interview.id, title: `${targetTitle} - ${job.position}`, start: requestedStart, durationMinutes: req.body.durationMinutes || 30,
              location: targetZoomLink || venue || 'DYPIU Pune Campus', description: notes || '', url: targetZoomLink || undefined
            }))] : undefined,
            to: contact.email,
            candidateName: contact.name,
            jobTitle: job.position,
            interviewTitle: targetTitle,
            interviewDate: targetDate,
            startTime: targetStartTime,
            endTime: targetEndTime,
            zoomLink: targetZoomLink,
            zoomMeetingId,
            zoomPassword,
            interviewerName,
            interviewType: interviewType || 'Technical',
            notes
          });

          const emailStatus = mailRes.success ? 'SENT' : 'FAILED';
          await prisma.interviewCandidate.updateMany({
            where: { interviewId: interview.id, candidateId: cId },
            data: {
              emailSent: mailRes.success,
              emailSentAt: new Date(),
              emailStatus
            }
          });
          if (mailRes.success) emailsSentCount++;
        }

        // In-app Notification
        if (candidateRecord?.userId) {
          await prisma.notification.create({
            data: {
              userId: candidateRecord.userId,
              content: `Interview Scheduled: Your interview for "${job.position}" is set for ${new Date(targetDate).toLocaleDateString('en-IN')} at ${targetStartTime} via Zoom.`
            }
          }).catch(() => {});
        }
      } catch (err) {
        console.error(`Failed to send interview email to candidate ${cId}:`, err.message);
      }
    }

    // Asynchronously dispatch interview invite with Zoom link to ALL selected panelists
    if (Array.isArray(panelistMemberIds) && panelistMemberIds.length > 0) {
      try {
        const panelists = await prisma.panelMember.findMany({
          where: { id: { in: panelistMemberIds } },
          include: { panel: true }
        });
        // Panelists need a login to score: create one (and e-mail it) for anyone who has none.
        await ensurePanelistAccounts(panelists, req.user);

        // Resolve candidate names for panelist email
        const candidateNames = candidateApplications.map(a => {
          const contact = resolveCandidateContact(a.applicant, a);
          return contact.name || a.applicant?.name || 'Candidate';
        });
        const candidateNamesStr = candidateNames.length > 1
          ? `${candidateNames[0]} (+${candidateNames.length - 1} other${candidateNames.length > 2 ? 's' : ''})`
          : candidateNames[0] || 'Candidate';

        const scheduledDateObj = requestedStart || new Date(targetDate);

        // Fetch candidate resume & CV attachments
        const allAttachments = [];
        if (requestedStart) {
          allAttachments.push(icsAttachment(buildIcs({
            id: interview.id, title: `Panel: ${targetTitle} - ${job.position}`, start: requestedStart, durationMinutes: req.body.durationMinutes || 30,
            location: targetZoomLink || venue || 'DYPIU Pune Campus', description: notes || '', url: targetZoomLink || undefined
          })));
        }
        for (const cApp of candidateApplications) {
          const cContact = resolveCandidateContact(cApp.applicant, cApp);
          const atts = await getCandidateResumeAndCvAttachments(cApp.id, cApp.applicantId, cContact.name);
          allAttachments.push(...atts);
        }

        for (const panelist of panelists) {
          if (panelist.email) {
            const otherPanelists = panelists.filter(p => p.id !== panelist.id).map(p => p.name);
            sendPanelistInterviewInvite({
              to: panelist.email,
              panelistName: panelist.name,
              candidateName: candidateNamesStr,
              position: job.position,
              panelName: panelist.panel?.name || 'Interview Panel',
              scheduledAt: scheduledDateObj,
              durationMinutes: 30,
              zoomJoinUrl: targetZoomLink,
              zoomStartUrl: targetZoomLink,
              zoomMeetingId,
              zoomPassword,
              otherPanelists,
              notes,
              attachments: allAttachments
            }).catch(err => console.error(`Failed to send interview email to panelist ${panelist.email}:`, err.message));
          }
        }
      } catch (err) {
        console.error('Failed to dispatch emails to panelists:', err.message);
      }
    }

    // Update parent interview email status
    await prisma.interview.update({
      where: { id: interview.id },
      data: {
        emailSent: emailsSentCount > 0,
        emailSentAt: new Date(),
        emailStatus: emailsSentCount > 0 ? 'SENT' : 'FAILED'
      }
    }).catch(() => {});

    await logAuditAction({
      action: 'ZOOM_INTERVIEW_SCHEDULED',
      userId: req.user.id,
      targetType: 'Interview',
      targetId: interview.id,
      details: {
        title: targetTitle,
        jobId,
        candidatesCount: selectedCandidateIds.length,
        zoomLink: targetZoomLink,
        date: targetDate,
        emailsSentCount
      },
      req
    });

    return res.status(201).json({
      message: `Interview scheduled successfully. Meeting link sent to ${selectedCandidateIds.length} candidate(s).`,
      interviewId: interview.id,
      emailsSentCount
    });
  } catch (error) {
    console.error('Create interview error:', error);
    return res.status(500).json({ error: 'Failed to schedule interview.' });
  }
}

let interviewColumnsEnsured = false;
async function ensureInterviewColumns() {
  if (interviewColumnsEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        BEGIN
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "title" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "startTime" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "endTime" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "zoomLink" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "zoomMeetingId" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "zoomPassword" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "interviewerName" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "interviewType" TEXT DEFAULT 'Technical';
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "notes" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "emailSent" BOOLEAN NOT NULL DEFAULT false;
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "emailSentAt" TIMESTAMP(3);
          ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "emailStatus" TEXT NOT NULL DEFAULT 'PENDING';
          ALTER TABLE "Interview" ALTER COLUMN "applicationId" DROP NOT NULL;
          ALTER TABLE "Interview" ALTER COLUMN "candidateId" DROP NOT NULL;
        EXCEPTION WHEN others THEN
        END;
      END $$;
    `);
    interviewColumnsEnsured = true;
  } catch (err) {
    // Non-postgres DB or already configured
  }
}

/**
 * List all scheduled interviews with candidate details & Zoom link status.
 */
async function getAllInterviews(req, res) {
  try {
    await ensureInterviewColumns();

    const { status, interviewType, search } = req.query;

    const where = {};
    if (status && status !== 'ALL') {
      where.status = status;
    }
    if (interviewType && interviewType !== 'ALL') {
      where.interviewType = interviewType;
    }
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { zoomMeetingId: { contains: search, mode: 'insensitive' } },
        { interviewerName: { contains: search, mode: 'insensitive' } },
        { job: { position: { contains: search, mode: 'insensitive' } } }
      ];
    }

    let interviews = [];

    // Attempt 1: Full relations including panel, selectedMembers, and candidates
    try {
      interviews = await prisma.interview.findMany({
        where,
        include: {
          job: true,
          candidate: { include: { user: { select: { id: true, email: true } } } },
          application: {
            include: {
              applicant: { include: { user: { select: { id: true, email: true } } } }
            }
          },
          panel: true,
          selectedMembers: {
            include: {
              member: true
            }
          },
          candidates: {
            include: {
              candidate: { include: { user: { select: { id: true, email: true } } } },
              application: true
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });
    } catch (primaryErr) {
      console.warn('[getAllInterviews] Primary query failed, attempting schema-resilient fallback:', primaryErr.message);

      // Attempt 2: Fallback query without selectedMembers / candidates if tables are un-migrated
      try {
        interviews = await prisma.interview.findMany({
          where,
          include: {
            job: true,
            candidate: { include: { user: { select: { id: true, email: true } } } },
            application: true,
            panel: true
          },
          orderBy: { createdAt: 'desc' }
        });
      } catch (secondaryErr) {
        console.warn('[getAllInterviews] Secondary query failed, attempting basic query:', secondaryErr.message);

        // Attempt 3: Basic query guaranteed to work on any schema
        interviews = await prisma.interview.findMany({
          where,
          include: {
            job: true,
            candidate: true
          },
          orderBy: { createdAt: 'desc' }
        });
      }
    }

    return res.json(interviews);
  } catch (error) {
    console.error('Fetch interviews error:', error);
    return res.status(500).json({ error: error.message || 'Failed to retrieve interviews.' });
  }
}

/**
 * Get interviews for logged-in Applicant (Candidate Portal side).
 */
async function getMyInterviews(req, res) {
  try {
    const userId = req.user.id;
    const userEmail = (req.user.email || '').toLowerCase().trim();

    const applicants = await prisma.applicant.findMany({
      where: {
        OR: [
          { userId },
          { user: { email: { equals: userEmail, mode: 'insensitive' } } }
        ]
      },
      select: { id: true }
    });

    const candidateIds = applicants.map(a => a.id);
    if (req.user.applicantId && !candidateIds.includes(req.user.applicantId)) {
      candidateIds.push(req.user.applicantId);
    }

    if (candidateIds.length === 0) {
      return res.json([]);
    }

    const interviews = await prisma.interview.findMany({
      where: {
        OR: [
          { candidateId: { in: candidateIds } },
          { candidates: { some: { candidateId: { in: candidateIds } } } }
        ]
      },
      include: {
        job: {
          include: {
            school: true,
            departmentRef: true
          }
        },
        application: true,
        panel: {
          include: {
            members: true
          }
        },
        selectedMembers: {
          include: {
            member: true
          }
        },
        candidates: {
          where: { candidateId: { in: candidateIds } }
        }
      },
      orderBy: [
        { scheduledAt: 'asc' },
        { date: 'asc' }
      ]
    });

    return res.json(interviews);
  } catch (error) {
    console.error('Get my interviews error:', error);
    return res.status(500).json({ error: 'Failed to fetch candidate interviews.' });
  }
}

/**
 * Get Interview Calendar view.
 */
async function getInterviewCalendar(req, res) {
  try {
    // HR sees every interview; a panelist only the ones they sit on; nobody else has a use for it.
    if (!isAdminRole(req.user.role) && !isCommittee(req.user.role)) return res.status(403).json({ error: 'You do not have access to the interview calendar.' });
    const interviews = await prisma.interview.findMany({
      where: isAdminRole(req.user.role) ? undefined : interviewsOfMember(req.user.email),
      select: {
        id: true,
        title: true,
        date: true,
        time: true,
        startTime: true,
        endTime: true,
        mode: true,
        zoomLink: true,
        round: true,
        interviewType: true,
        status: true,
        candidates: {
          select: {
            candidate: { select: { name: true } }
          }
        },
        candidate: { select: { name: true } },
        job: { select: { position: true, department: true } }
      },
      orderBy: { date: 'asc' }
    });

    return res.json(interviews);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to fetch interview calendar.' });
  }
}

/**
 * Get Interview Details by ID.
 */
async function getInterviewById(req, res) {
  const { id } = req.params;

  try {
    const interview = await prisma.interview.findUnique({
      where: { id },
      include: {
        candidate: { include: { user: { select: { id: true, email: true } } } },
        job: true,
        application: true,
        candidates: {
          include: {
            candidate: { include: { user: { select: { id: true, email: true } } } },
            application: true
          }
        },
        selectedMembers: { include: { member: true } },
        recusals: true,
        evaluations: true
      }
    });

    if (!interview) {
      return res.status(404).json({ error: 'Interview not found.' });
    }
    if (!isAdminRole(req.user.role)) {
      if (!(await isPanelistOf(req.user, interview.id))) return res.status(404).json({ error: 'Interview not found.' });
      // A panel member sees only their own score sheet.
      interview.evaluations = interview.evaluations.filter((e) => e.evaluatorId === req.user.id);
      interview.recusals = [];
    }

    return res.json(interview);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to fetch interview.' });
  }
}

/**
 * Reschedule Interview (Updates details & sends Rescheduled email to all candidates).
 */
async function rescheduleInterview(req, res) {
  const { id } = req.params;
  const {
    date,
    startTime,
    endTime,
    zoomLink,
    zoomMeetingId,
    zoomPassword,
    interviewerName,
    notes
  } = req.body;

  try {
    const existing = await prisma.interview.findUnique({
      where: { id },
      include: {
        job: true,
        candidates: {
          include: {
            candidate: { include: { user: { select: { id: true, email: true } } } },
            application: true
          }
        }
      }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    const updatedDate = date ? new Date(date) : existing.date;
    const updatedStartTime = startTime || existing.startTime || existing.time;
    const updatedEndTime = endTime || existing.endTime;
    const updatedZoomLink = zoomLink || existing.zoomLink;

    // Keep the stored instant in step with the new clock time (read as IST), so every screen shows the same time.
    const newInstant = combineDateAndTime(date || existing.scheduledAt || existing.date, updatedStartTime);

    const updated = await prisma.interview.update({
      where: { id },
      data: {
        date: updatedDate,
        ...(newInstant ? { scheduledAt: newInstant } : {}),
        time: updatedStartTime,
        startTime: updatedStartTime,
        endTime: updatedEndTime,
        zoomLink: updatedZoomLink,
        meetingLink: updatedZoomLink,
        ...(zoomMeetingId !== undefined ? { zoomMeetingId } : {}),
        ...(zoomPassword !== undefined ? { zoomPassword } : {}),
        ...(interviewerName !== undefined ? { interviewerName } : {}),
        ...(notes !== undefined ? { notes } : {}),
        status: 'RESCHEDULED'
      }
    });

    // Notify all candidates of the new schedule via Email
    const candidateList = existing.candidates.length > 0
      ? existing.candidates
      : (existing.candidateId ? [{ candidateId: existing.candidateId, candidate: existing.candidate }] : []);

    for (const item of candidateList) {
      try {
        const contact = resolveCandidateContact(item.candidate, item.application);
        if (contact.email) {
          await sendInterviewScheduledEmail({
            to: contact.email,
            candidateName: contact.name,
            jobTitle: existing.job?.position,
            interviewTitle: existing.title,
            interviewDate: updatedDate,
            startTime: updatedStartTime,
            endTime: updatedEndTime,
            zoomLink: updatedZoomLink,
            zoomMeetingId: zoomMeetingId || existing.zoomMeetingId,
            zoomPassword: zoomPassword || existing.zoomPassword,
            interviewerName: interviewerName || existing.interviewerName,
            interviewType: existing.interviewType,
            notes: notes || existing.notes,
            isRescheduled: true
          });
        }
      } catch (err) {
        console.error('Failed to send rescheduled email:', err.message);
      }
    }

    await logAuditAction({
      action: 'INTERVIEW_RESCHEDULED',
      userId: req.user.id,
      targetType: 'Interview',
      targetId: id,
      details: { newDate: updatedDate, newStartTime: updatedStartTime },
      req
    });

    return res.json({ message: 'Interview rescheduled and updated details emailed to candidates.', interview: updated });
  } catch (error) {
    console.error('Reschedule error:', error);
    return res.status(500).json({ error: 'Failed to reschedule interview.' });
  }
}

/**
 * Cancel Interview (Sends cancellation email to candidate(s)).
 */
async function cancelInterview(req, res) {
  const { id } = req.params;
  const { reason } = req.body;

  try {
    const existing = await prisma.interview.findUnique({
      where: { id },
      include: {
        job: true,
        candidates: {
          include: {
            candidate: { include: { user: { select: { id: true, email: true } } } },
            application: true
          }
        }
      }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    const updated = await prisma.interview.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancellationReason: reason || 'Administrative reschedule'
      }
    });

    // Dispatch cancellation email to all candidates
    const candidateList = existing.candidates.length > 0
      ? existing.candidates
      : (existing.candidateId ? [{ candidate: existing.candidate }] : []);

    for (const item of candidateList) {
      try {
        const contact = resolveCandidateContact(item.candidate, item.application);
        if (contact.email) {
          await sendInterviewCancelledEmail({
            to: contact.email,
            candidateName: contact.name,
            jobTitle: existing.job?.position,
            interviewTitle: existing.title,
            interviewDate: existing.date,
            reason: reason || 'Administrative reschedule'
          });
        }
      } catch (err) {
        console.error('Failed to send cancellation email:', err.message);
      }
    }

    await logAuditAction({
      action: 'INTERVIEW_CANCELLED',
      userId: req.user.id,
      targetType: 'Interview',
      targetId: id,
      details: { reason },
      req
    });

    return res.json({ message: 'Interview cancelled and notification sent to candidates.', interview: updated });
  } catch (error) {
    console.error('Cancel interview error:', error);
    return res.status(500).json({ error: 'Failed to cancel interview.' });
  }
}

/**
 * Resend Interview Email to specific or all candidates.
 */
async function resendInterviewEmail(req, res) {
  const { id } = req.params;
  const { candidateId } = req.body;

  try {
    const interview = await prisma.interview.findUnique({
      where: { id },
      include: {
        job: true,
        candidates: {
          include: {
            candidate: { include: { user: { select: { id: true, email: true } } } },
            application: true
          }
        }
      }
    });

    if (!interview) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    const targets = candidateId
      ? interview.candidates.filter(c => c.candidateId === candidateId)
      : interview.candidates;

    if (targets.length === 0) {
      return res.status(400).json({ error: 'No matching candidates found for this interview.' });
    }

    let sentCount = 0;
    for (const target of targets) {
      const contact = resolveCandidateContact(target.candidate, target.application);
      if (contact.email) {
        const mailRes = await sendInterviewScheduledEmail({
          to: contact.email,
          candidateName: contact.name,
          jobTitle: interview.job?.position,
          interviewTitle: interview.title,
          interviewDate: interview.date,
          startTime: interview.startTime || interview.time,
          endTime: interview.endTime,
          zoomLink: interview.zoomLink || interview.meetingLink,
          zoomMeetingId: interview.zoomMeetingId,
          zoomPassword: interview.zoomPassword,
          interviewerName: interview.interviewerName,
          interviewType: interview.interviewType,
          notes: interview.notes
        });

        if (mailRes.success) {
          await prisma.interviewCandidate.update({
            where: { id: target.id },
            data: {
              emailSent: true,
              emailSentAt: new Date(),
              emailStatus: 'SENT'
            }
          });
          sentCount++;
        }
      }
    }

    return res.json({
      message: `Interview details email resent to ${sentCount} candidate(s).`,
      sentCount
    });
  } catch (error) {
    console.error('Resend email error:', error);
    return res.status(500).json({ error: 'Failed to resend interview email.' });
  }
}

/**
 * Update Interview generic fields.
 */
async function updateInterview(req, res) {
  const { id } = req.params;
  const data = req.body || {};

  try {
    const editable = [
      'title', 'date', 'time', 'startTime', 'endTime', 'mode', 'venue',
      'meetingLink', 'zoomLink', 'zoomMeetingId', 'zoomPassword',
      'interviewerName', 'interviewType', 'notes', 'round', 'status'
    ];
    const updateData = {};
    for (const key of editable) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }
    if (updateData.date) updateData.date = new Date(updateData.date);

    const updated = await prisma.interview.update({
      where: { id },
      data: updateData
    });

    return res.json({ message: 'Interview updated.', interview: updated });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update interview.' });
  }
}

/**
 * Assign Panel Members to an Interview.
 */
async function assignPanelMembers(req, res) {
  const { id } = req.params;
  const memberIds = req.body.memberIds || req.body.panelistMemberIds;

  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    return res.status(400).json({ error: 'memberIds must list at least one panel member.' });
  }

  try {
    const interview = await prisma.interview.findUnique({ where: { id }, select: { id: true, scheduledAt: true, date: true, time: true, startTime: true, durationMinutes: true, candidateId: true, candidates: { select: { candidateId: true } } } });
    if (!interview) return res.status(404).json({ error: 'Interview not found.' });
    const members = await prisma.panelMember.findMany({ where: { id: { in: memberIds }, isActive: true }, select: { id: true } });
    if (members.length === 0) return res.status(400).json({ error: 'None of the selected panel members is active.' });

    const ivJob = await prisma.job.findUnique({ where: { id: (await prisma.interview.findUnique({ where: { id }, select: { jobId: true } })).jobId } });
    const barred = await ineligibleMembers(prisma, members.map((m) => m.id), ivJob);
    if (barred.length) return res.status(400).json({ error: ineligibleMessage(barred, ivJob) });

    if (!req.body.force) {
      const { startOfInterview } = require('../services/interviewScheduling');
      const conflicts = await findConflicts({ start: startOfInterview(interview), durationMinutes: interview.durationMinutes, memberIds: members.map((m) => m.id), candidateIds: [], excludeInterviewId: id });
      if (conflicts.length) return res.status(409).json({ error: conflictMessage(conflicts), conflicts });
    }

    await prisma.$transaction(async (tx) => {
      await tx.interviewPanelist.deleteMany({ where: { interviewId: id } });
      await tx.interviewPanelist.createMany({ data: members.map((m) => ({ interviewId: id, memberId: m.id })) });
    });
    await ensurePanelistAccounts(await prisma.panelMember.findMany({ where: { id: { in: members.map((m) => m.id) } } }), req.user);

    return res.json({ message: 'Interview panel updated successfully.' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to assign panel members.' });
  }
}

/**
 * Delete Interview.
 */
async function deleteInterview(req, res) {
  const { id } = req.params;

  try {
    await prisma.interview.delete({ where: { id } });
    return res.json({ message: 'Interview deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to remove interview.' });
  }
}

/**
 * FEATURE 1: Schedule Interview with Panel A/B/C, panelists, Zoom meeting & automated emails.
 * Canonical single-path handler for scheduling and rescheduling.
 */
async function scheduleInterviewWithPanel(req, res) {
  const {
    applicationId,
    panelId,
    panelistIds = [],
    panelistMemberIds = [],
    scheduledAt,
    durationMinutes = 30,
    notes,
    zoomJoinUrl
  } = req.body;

  const targetMemberIds = (Array.isArray(panelistIds) && panelistIds.length > 0)
    ? panelistIds
    : (Array.isArray(panelistMemberIds) ? panelistMemberIds : []);

  if (!applicationId || !panelId || !scheduledAt) {
    return res.status(400).json({ error: 'Application, panel, and scheduled date/time are required.' });
  }

  if (targetMemberIds.length === 0) {
    return res.status(400).json({ error: 'Please select at least one panelist member for the interview.' });
  }

  try {
    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        applicant: { include: { user: { select: { id: true, email: true } } } },
        job: true
      }
    });

    if (!application) {
      return res.status(404).json({ error: 'Application record not found.' });
    }
    if (!SCHEDULABLE_STATUSES.includes(application.status)) {
      return res.status(400).json({ error: schedulingBlockedMessage([application]) });
    }

    const panel = await prisma.interviewPanel.findUnique({
      where: { id: panelId },
      include: {
        members: {
          where: { id: { in: targetMemberIds }, isActive: true }
        }
      }
    });

    if (!panel) {
      return res.status(404).json({ error: 'Interview panel not found.' });
    }

    const selectedMembers = panel.members;
    if (selectedMembers.length === 0) {
      return res.status(400).json({ error: 'Selected panelists are invalid or inactive in this panel.' });
    }

    const barred = await ineligibleMembers(prisma, selectedMembers.map((m) => m.id), application.job);
    if (barred.length) return res.status(400).json({ error: ineligibleMessage(barred, application.job) });

    // Double-booking check. HR can knowingly override with force = true.
    if (!req.body.force) {
      const conflicts = await findConflicts({
        start: new Date(scheduledAt), durationMinutes: Number(durationMinutes) || 30,
        memberIds: selectedMembers.map((m) => m.id), candidateIds: [application.applicantId]
      });
      if (conflicts.length) return res.status(409).json({ error: conflictMessage(conflicts), conflicts });
    }

    // Resolve candidate contact & names
    const candidateContact = resolveCandidateContact(application.applicant, application);
    const candidateName = candidateContact.name || application.applicant?.name || 'Candidate';
    const positionName = application.job?.position || 'Faculty Position';

    // 1. Zoom Meeting Creation (or manual fallback)
    const zoomTopic = `DYPIU Interview — ${candidateName} — ${positionName}`;
    let zoomResult = { success: false };
    try {
      zoomResult = await createZoomMeeting({
        topic: zoomTopic,
        startTime: scheduledAt,
        durationMinutes: Number(durationMinutes) || 30,
        agenda: notes || `DYPIU Recruitment Panel Interview (${panel.name})`
      });
    } catch (zErr) {
      console.warn('Zoom meeting creation skipped:', zErr.message);
    }

    const effectiveJoinUrl = zoomResult.joinUrl || zoomJoinUrl || null;
    const scheduledDateObj = new Date(scheduledAt);
    const timeStr = formatIstTime(scheduledDateObj);

    // 2. Persist Interview and InterviewPanelist records
    // Check if an active interview already exists for this application to avoid duplicates
    const interview = await prisma.$transaction(async (tx) => {
      const existingInterview = await tx.interview.findFirst({
        where: {
          applicationId: application.id,
          status: { in: ['SCHEDULED', 'RESCHEDULED'] }
        },
        orderBy: { createdAt: 'desc' }
      });

      const interviewData = {
        title: `Interview — ${panel.name} — ${positionName}`,
        jobId: application.jobId,
        applicationId: application.id,
        candidateId: application.applicantId,
        panelId: panel.id,
        scheduledAt: scheduledDateObj,
        durationMinutes: Number(durationMinutes) || 30,
        date: scheduledDateObj,
        time: timeStr,
        startTime: timeStr,
        mode: 'ZOOM',
        venue: 'Zoom Video Conference',
        meetingLink: effectiveJoinUrl || '',
        zoomLink: effectiveJoinUrl || '',
        zoomJoinUrl: effectiveJoinUrl,
        zoomStartUrl: zoomResult.startUrl || null,
        zoomMeetingId: zoomResult.meetingId || null,
        zoomPassword: zoomResult.password || null,
        interviewerName: selectedMembers.map(m => m.name).join(', '),
        interviewType: `${panel.name} Interview`,
        notes: notes || null,
        round: panel.name,
        status: 'SCHEDULED',
        emailStatus: 'SENT',
        createdById: req.user?.id || null
      };

      let currentInterview;

      if (existingInterview) {
        // Update existing interview
        currentInterview = await tx.interview.update({
          where: { id: existingInterview.id },
          data: interviewData
        });

        // Re-assign panelists
        await tx.interviewPanelist.deleteMany({
          where: { interviewId: existingInterview.id }
        });

        await tx.interviewPanelist.createMany({
          data: selectedMembers.map(m => ({
            interviewId: existingInterview.id,
            memberId: m.id
          }))
        });
      } else {
        // Create new interview
        currentInterview = await tx.interview.create({
          data: {
            ...interviewData,
            selectedMembers: {
              create: selectedMembers.map(m => ({ memberId: m.id }))
            }
          }
        });

        // Link candidate for unified interview tracking
        await tx.interviewCandidate.create({
          data: {
            interviewId: currentInterview.id,
            candidateId: application.applicantId,
            applicationId: application.id,
            emailStatus: 'SENT',
            attendanceStatus: 'PENDING'
          }
        });
      }

      // Update application status to INTERVIEW_SCHEDULED and log the history
      await advanceToInterviewScheduled(
        tx, application, req.user.id,
        `Scheduled for interview with ${panel.name} on ${scheduledDateObj.toLocaleDateString('en-IN')} at ${timeStr}${effectiveJoinUrl ? ' via Zoom.' : '.'}`
      );

      return currentInterview;
    });

    // 3. Dispatch Emails asynchronously (failure-tolerant)
    if (candidateContact.email) {
      sendCandidateInterviewInvite({
        to: candidateContact.email,
        candidateName,
        position: positionName,
        panelName: panel.name,
        scheduledAt: scheduledDateObj,
        durationMinutes: Number(durationMinutes) || 30,
        zoomJoinUrl: effectiveJoinUrl,
        zoomMeetingId: zoomResult.meetingId,
        zoomPassword: zoomResult.password,
        notes,
        attachments: [icsAttachment(buildIcs({
          id: interview.id, title: `DYPIU interview - ${positionName}`, start: scheduledDateObj, durationMinutes: Number(durationMinutes) || 30,
          location: effectiveJoinUrl || 'Online', description: `${panel.name}${notes ? `\n${notes}` : ''}`, url: effectiveJoinUrl || undefined
        }))]
      }).catch(err => console.error('[Email Error] Candidate invite:', err));
    }

    // Fetch candidate resume & CV attachments (+ the calendar invitation)
    const candidateAttachments = await getCandidateResumeAndCvAttachments(
      application.id,
      application.applicantId,
      candidateName
    );
    candidateAttachments.push(icsAttachment(buildIcs({
      id: interview.id, title: `Panel: ${candidateName} - ${positionName}`, start: scheduledDateObj, durationMinutes: Number(durationMinutes) || 30,
      location: effectiveJoinUrl || 'Online', description: `${panel.name}${notes ? `\n${notes}` : ''}`, url: effectiveJoinUrl || undefined
    })));

    // Panelists need a login to score: create one (and e-mail it) for anyone who has none.
    await ensurePanelistAccounts(selectedMembers, req.user);

    for (const member of selectedMembers) {
      if (member.email) {
        const otherPanelists = selectedMembers.filter(m => m.id !== member.id).map(m => m.name);
        sendPanelistInterviewInvite({
          to: member.email,
          panelistName: member.name,
          candidateName,
          position: positionName,
          panelName: panel.name,
          scheduledAt: scheduledDateObj,
          durationMinutes: Number(durationMinutes) || 30,
          zoomStartUrl: zoomResult.startUrl,
          zoomJoinUrl: effectiveJoinUrl,
          zoomMeetingId: zoomResult.meetingId,
          zoomPassword: zoomResult.password,
          otherPanelists,
          notes,
          attachments: candidateAttachments
        }).catch(err => console.error(`[Email Error] Panelist ${member.email}:`, err));
      }
    }

    if (req.user) {
      logAuditAction({ action: 'SCHEDULE_PANEL_INTERVIEW', userId: req.user.id, targetType: 'Interview', targetId: interview.id, details: { panelId, scheduledAt, zoomMeetingId: zoomResult.meetingId }, req });
    }

    return res.status(201).json({
      success: true,
      message: 'Interview scheduled successfully.',
      interview,
      zoomCreated: Boolean(zoomResult.success),
      zoomWarning: zoomResult.success ? null : (effectiveJoinUrl ? 'Using manual meeting link.' : 'Interview saved. Meeting link will be shared by HR.')
    });
  } catch (error) {
    console.error('Schedule interview with panel error:', error);
    return res.status(500).json({ error: error.message || 'Failed to schedule interview.' });
  }
}

module.exports = {
  createInterview,
  scheduleInterviewWithPanel,
  getAllInterviews,
  getMyInterviews,
  getInterviewCalendar,
  getInterviewById,
  updateInterview,
  rescheduleInterview,
  cancelInterview,
  resendInterviewEmail,
  assignPanelMembers,
  deleteInterview
};


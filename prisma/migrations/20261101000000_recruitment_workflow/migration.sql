-- Staff security
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordChangedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "totpSecret" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "totpEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "recoveryCodes" TEXT;

-- Notifications
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "type" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "link" TEXT;

-- Vacancies: reservation, approval, deadline log
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "postsByCategory" TEXT;
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "submittedForApprovalAt" TIMESTAMP(3);
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "approvalNote" TEXT;
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "approvedById" TEXT;
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "deadlineExtensions" TEXT;
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "autoClosedAt" TIMESTAMP(3);

-- Interviews
ALTER TABLE "InterviewCandidate" ADD COLUMN IF NOT EXISTS "rsvpStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "InterviewCandidate" ADD COLUMN IF NOT EXISTS "rsvpAt" TIMESTAMP(3);
ALTER TABLE "InterviewCandidate" ADD COLUMN IF NOT EXISTS "rsvpNote" TEXT;
ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "rubricId" TEXT;
ALTER TABLE "Evaluation" ADD COLUMN IF NOT EXISTS "rubricId" TEXT;
ALTER TABLE "Evaluation" ADD COLUMN IF NOT EXISTS "scores" TEXT;

CREATE TABLE IF NOT EXISTS "EvaluationRubric" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "appliesTo" TEXT NOT NULL DEFAULT 'ANY',
    "criteria" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EvaluationRubric_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "EvaluationRubric_appliesTo_idx" ON "EvaluationRubric"("appliesTo");

CREATE TABLE IF NOT EXISTS "Recusal" (
    "id" TEXT NOT NULL,
    "interviewId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Recusal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Recusal_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "Interview"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Recusal_interviewId_userId_key" ON "Recusal"("interviewId", "userId");
CREATE INDEX IF NOT EXISTS "Recusal_interviewId_idx" ON "Recusal"("interviewId");

-- Offers and onboarding
CREATE TABLE IF NOT EXISTS "Offer" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "salary" TEXT,
    "joiningDate" TIMESTAMP(3),
    "respondBy" TIMESTAMP(3),
    "terms" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OFFERED',
    "declineReason" TEXT,
    "checklist" TEXT,
    "issuedById" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Offer_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Offer_applicationId_key" ON "Offer"("applicationId");
CREATE INDEX IF NOT EXISTS "Offer_status_idx" ON "Offer"("status");

-- Talent pool
CREATE TABLE IF NOT EXISTS "TalentPoolNote" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "tags" TEXT,
    "note" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TalentPoolNote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TalentPoolNote_applicantId_key" ON "TalentPoolNote"("applicantId");

-- E-mail templates and scheduled reports
CREATE TABLE IF NOT EXISTS "EmailTemplate" (
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmailTemplate_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "ReportSchedule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "recipients" TEXT NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT 'WEEKLY',
    "dayOfWeek" INTEGER NOT NULL DEFAULT 1,
    "dayOfMonth" INTEGER NOT NULL DEFAULT 1,
    "hour" INTEGER NOT NULL DEFAULT 8,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReportSchedule_pkey" PRIMARY KEY ("id")
);

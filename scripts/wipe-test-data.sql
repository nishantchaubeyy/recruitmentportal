-- Removes ALL recruitment data except one staff account. Run only through scripts/wipe-test-data.sh.
--
-- Deleted : vacancies, applicants and their accounts, applications and documents, interviews, evaluations,
--           offers, notifications, e-mail logs, talent-pool notes, interest forms, panel members,
--           every staff account except the one kept, and (when :wipe_audit = 1) the audit log.
-- Kept    : the one staff account, the university structure (schools/departments/programs/positions),
--           the interview panels themselves, scoring rubrics, e-mail templates and report schedules.
\set ON_ERROR_STOP on

BEGIN;

-- :keep is a comma-separated list of e-mails. The first one must exist and be an active administrator.
-- (psql does not substitute variables inside DO $$ blocks, so the check uses \gset / \if.)
SELECT NOT EXISTS (
  SELECT 1 FROM "User"
  WHERE lower(email) = lower(split_part(:'keep', ',', 1)) AND role IN ('SUPER_ADMIN', 'ADMIN') AND status = 'ACTIVE'
) AS keep_missing \gset
\if :keep_missing
  \echo 'No active SUPER_ADMIN/ADMIN account exists for the first kept e-mail. Nothing was deleted.'
  SELECT 1/0;
\endif

TRUNCATE TABLE
  "Application", "Applicant", "Job", "Interview", "VacancyInterest", "DocumentRequest", "CandidateDocument",
  "Offer", "TalentPoolNote", "EmailLog", "PanelMember", "Evaluation", "Recusal", "Notification"
  RESTART IDENTITY CASCADE;

DELETE FROM "User" WHERE lower(email) <> ALL (string_to_array(lower(:'keep'), ','));

-- The audit log is append-only; erasing it means switching its protection triggers off for this transaction.
-- This needs the database owner. Skipped unless explicitly requested.
\if :wipe_audit
ALTER TABLE "AuditLog" DISABLE TRIGGER USER;
TRUNCATE TABLE "AuditLog" RESTART IDENTITY;
ALTER TABLE "AuditLog" ENABLE TRIGGER USER;
\endif

COMMIT;

-- What is left
SELECT 'User' AS table_name, count(*) FROM "User"
UNION ALL SELECT 'Job', count(*) FROM "Job"
UNION ALL SELECT 'Application', count(*) FROM "Application"
UNION ALL SELECT 'Applicant', count(*) FROM "Applicant"
UNION ALL SELECT 'Interview', count(*) FROM "Interview"
UNION ALL SELECT 'PanelMember', count(*) FROM "PanelMember"
UNION ALL SELECT 'AuditLog', count(*) FROM "AuditLog"
UNION ALL SELECT 'School (kept)', count(*) FROM "School"
UNION ALL SELECT 'InterviewPanel (kept)', count(*) FROM "InterviewPanel";
